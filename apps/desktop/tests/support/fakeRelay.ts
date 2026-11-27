import { createServer, Socket, AddressInfo } from 'node:net'
import { MAGIC, OP_REGISTER, OP_NEW_CONN, OP_DATA_CONN, OP_PING, OP_PONG, OP_CLOSE } from '@blocksuite2/protocol'

// A minimal relay that registers one client and can trigger a player connection.
export interface FakeRelay {
  addr: string
  registeredToken: () => string | null
  /** Resolves with the token as soon as a register frame lands. */
  whenRegistered: () => Promise<string>
  /** How many register frames have been received (one per control connection). */
  registrations: () => number
  /** Signals OP_NEW_CONN and resolves with the data conn the client dials back. */
  openPlayerConn(opts?: { split?: boolean }): Promise<Socket>
  /** openPlayerConn + writes "ping" and captures what the local server echoes. */
  triggerPlayer(opts?: { split?: boolean }): Promise<void>
  lastEcho: () => string
  /** Drops the control connection, as the relay does when a token fails to verify. */
  dropControl(): void
  /** Resolves with each ping's token, in order, so a test can await the heartbeat. */
  whenPinged: () => Promise<string>
  /** Answers a ping the way the real relay does. */
  pong: () => void
  /** Sends a close frame and hangs up, as the relay does on eviction or shutdown. */
  closeWith: (reason: number, message: string) => void
  close(): Promise<void>
}

const PAIR_TIMEOUT_MS = 2000

export async function startFakeRelay(): Promise<FakeRelay> {
  let control: Socket | null = null
  let token: string | null = null
  let registrations = 0
  const registeredWaiters = new Set<(t: string) => void>()
  const pending = new Map<bigint, (s: Socket) => void>()
  let seq = 0n
  let echoed = ''
  // Ping tokens the client has sent on the control connection, queued so a
  // whenPinged() called before the ping arrives still resolves in order.
  const pingTokens: string[] = []
  const pingWaiters: Array<(t: string) => void> = []
  function onPingToken(tok: string): void {
    const w = pingWaiters.shift()
    if (w) w(tok)
    else pingTokens.push(tok)
  }
  // Track every accepted socket so close() can force them shut — node's
  // net.Server#close() waits for all live connections to end on their own,
  // which would hang forever here since the piped data/backend sockets are
  // never explicitly closed by either side.
  const conns = new Set<Socket>()

  const server = createServer((sock) => {
    conns.add(sock)
    sock.on('close', () => conns.delete(sock))
    sock.on('error', () => sock.destroy())
    let head: Buffer = Buffer.alloc(0)
    const onData = (chunk: Buffer): void => {
      head = Buffer.concat([head, chunk])
      if (head.length < 5) return
      if (!head.subarray(0, 4).equals(Buffer.from(MAGIC))) { sock.destroy(); return }
      const op = head[4]
      sock.off('data', onData)
      if (op === OP_REGISTER) {
        // magic(4)+op(1)+len(2)+token
        const rest = head.subarray(5)
        const readAll = (buf: Buffer): void => {
          if (buf.length < 2) { sock.once('data', (c: Buffer) => readAll(Buffer.concat([buf, c]))); return }
          const len = buf.readUInt16BE(0)
          if (buf.length < 2 + len) { sock.once('data', (c: Buffer) => readAll(Buffer.concat([buf, c]))); return }
          token = buf.subarray(2, 2 + len).toString('utf8')
          // Anything past the register frame is already the client's next
          // frame (a ping can arrive coalesced with it in the same TCP
          // chunk, e.g. when the heartbeat fires right after connecting):
          // don't let readAll's own consumption drop it on the floor.
          const extra = buf.subarray(2 + len)
          control = sock
          registrations += 1
          for (const w of registeredWaiters) w(token)
          registeredWaiters.clear()
          // Registration done: the only frames the client sends from here on
          // are pings (0x04 | uint16 len | token) on this same connection.
          let pingBuf = Buffer.alloc(0)
          const handlePingData = (chunk: Buffer): void => {
            pingBuf = Buffer.concat([pingBuf, chunk])
            while (pingBuf.length >= 3 && pingBuf[0] === OP_PING) {
              const pingLen = pingBuf.readUInt16BE(1)
              if (pingBuf.length < 3 + pingLen) break
              onPingToken(pingBuf.subarray(3, 3 + pingLen).toString('utf8'))
              pingBuf = pingBuf.subarray(3 + pingLen)
            }
          }
          sock.on('data', handlePingData)
          if (extra.length > 0) handlePingData(extra)
        }
        readAll(rest)
      } else if (op === OP_DATA_CONN) {
        const rest = head.subarray(5)
        const readId = (buf: Buffer): void => {
          if (buf.length < 8) { sock.once('data', (c: Buffer) => readId(Buffer.concat([buf, c]))); return }
          const id = buf.readBigUInt64BE(0)
          const cb = pending.get(id); pending.delete(id)
          // Anything past the 8-byte id is already player payload: hand it back
          // to the stream so the pairing callback sees a complete byte flow.
          const extra = buf.subarray(8)
          if (extra.length > 0) sock.unshift(extra)
          if (cb) cb(sock)
        }
        readId(rest)
      } else { sock.destroy() }
    }
    sock.on('data', onData)
  })

  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as AddressInfo).port

  async function openPlayerConn(opts?: { split?: boolean }): Promise<Socket> {
    if (!control) throw new Error('no registered client')
    const id = ++seq
    return await new Promise<Socket>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`the client never dialled back for conn ${id}`))
      }, PAIR_TIMEOUT_MS)
      pending.set(id, (s) => { clearTimeout(timer); resolve(s) })
      const msg = Buffer.alloc(9); msg[0] = OP_NEW_CONN; msg.writeBigUInt64BE(id, 1)
      if (opts?.split) {
        // Exercise the client's framing: the 9-byte signal split across two TCP chunks.
        control!.write(msg.subarray(0, 3))
        setTimeout(() => control?.write(msg.subarray(3)), 10)
      } else {
        control!.write(msg)
      }
    })
  }

  return {
    addr: `127.0.0.1:${port}`,
    registeredToken: () => token,
    registrations: () => registrations,
    whenRegistered: () =>
      token !== null
        ? Promise.resolve(token)
        : new Promise<string>((resolve) => registeredWaiters.add(resolve)),
    lastEcho: () => echoed,
    openPlayerConn,
    async triggerPlayer(opts) {
      const dataConn = await openPlayerConn(opts)
      echoed = ''
      // the client piped dataConn <-> mcTarget; send "ping", the echo target returns it
      echoed = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('no echo from the local server')), PAIR_TIMEOUT_MS)
        let got = Buffer.alloc(0)
        dataConn.on('data', (c: Buffer) => {
          got = Buffer.concat([got, c])
          if (got.length >= 4) { clearTimeout(timer); resolve(got.subarray(0, 4).toString('utf8')) }
        })
        dataConn.write('ping')
      })
    },
    dropControl() { control?.destroy(); control = null },
    whenPinged: () =>
      pingTokens.length > 0
        ? Promise.resolve(pingTokens.shift() as string)
        : new Promise<string>((resolve) => pingWaiters.push(resolve)),
    pong() {
      if (!control) throw new Error('no registered client')
      control.write(Buffer.from([OP_PONG]))
    },
    closeWith(reason: number, message: string) {
      if (!control) throw new Error('no registered client')
      const msg = Buffer.from(message, 'utf8')
      const out = Buffer.alloc(4 + msg.length)
      out[0] = OP_CLOSE
      out[1] = reason
      out.writeUInt16BE(msg.length, 2)
      msg.copy(out, 4)
      const sock = control
      control = null
      // end() flushes the frame before sending FIN. write() followed by
      // destroy() -- even after the write's callback -- can still resolve to
      // an abortive close (RST) on some platforms, which is free to discard
      // data the peer hasn't read yet even if the OS already accepted it.
      sock.end(out)
    },
    async close() {
      control?.destroy()
      for (const s of conns) s.destroy()
      await new Promise<void>((r) => server.close(() => r()))
    }
  }
}

export async function startEchoTarget(): Promise<{ addr: string; close: () => Promise<void> }> {
  const conns = new Set<Socket>()
  const server = createServer((sock) => {
    conns.add(sock)
    sock.on('close', () => conns.delete(sock))
    sock.on('error', () => sock.destroy())
    sock.pipe(sock)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as AddressInfo).port
  return {
    addr: `127.0.0.1:${port}`,
    close: async () => {
      for (const s of conns) s.destroy()
      await new Promise<void>((r) => server.close(() => r()))
    }
  }
}

/** A port nothing listens on — dialling it is refused. */
export async function closedPort(): Promise<string> {
  const server = createServer()
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as AddressInfo).port
  await new Promise<void>((r) => server.close(() => r()))
  return `127.0.0.1:${port}`
}
