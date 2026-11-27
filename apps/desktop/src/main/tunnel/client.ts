import { Socket } from 'node:net'
import type { TunnelStatus } from '@blocksuite2/contracts'
import { MAGIC, OP_REGISTER, OP_NEW_CONN, OP_DATA_CONN, CLOSE_REPLACED, CLOSE_TOKEN_REJECTED, CLOSE_CAPACITY, CLOSE_SHUTTING_DOWN } from '@blocksuite2/protocol'
import { encodePing, decodeFrames } from './frames'

// Fallback only. The relay now answers a rejected registration with
// OP_CLOSE(token_rejected), exactly as it does mid-session, and the close-frame
// branch below is what classifies a rejection. This stopwatch remains for
// relays older than that change: with no frame to go on, a close this soon
// after registering and with no player signal in between is read as a
// rejection. It is a heuristic and misreads in both directions (an established
// tunnel dropping just after a reconnect looks terminal; a rejection whose FIN
// is slow looks retryable), which is precisely why the frame exists.
const REGISTER_GRACE_MS = 2000

const MAX_TOKEN_BYTES = 0xffff

const PING_INTERVAL_MS = 15_000
// Deliberately longer than the relay's own 45s heartbeat timeout. A symmetric
// deadline would have both ends give up at once and let scheduling noise decide
// who hangs up; with 60s the relay is reliably the side that ends a dead tunnel,
// and this is the backstop for a relay that has itself gone silent.
const PONG_TIMEOUT_MS = 60_000
const REFRESH_BEFORE_EXPIRY_MS = 60_000
const BACKOFF_STEPS_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]
const BACKOFF_JITTER = 0.2

function parseAddr(addr: string): { host: string; port: number } {
  const i = addr.lastIndexOf(':')
  if (i <= 0) throw new Error(`invalid address (expected host:port): ${addr}`)
  const host = addr.slice(0, i).replace(/^\[(.*)\]$/, '$1')
  const port = Number(addr.slice(i + 1))
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`invalid port in address: ${addr}`)
  }
  return { host, port }
}

// Socket errors that mean the relay itself could not be reached.
const RELAY_NET_ERRORS = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ECONNRESET'])
function relayErrorCode(err: unknown): TunnelStatus['code'] {
  const code = (err as NodeJS.ErrnoException | null)?.code
  return typeof code === 'string' && RELAY_NET_ERRORS.has(code) ? 'RELAY_UNREACHABLE' : undefined
}

export function createTunnelClient(deps: {
  relayAddr: string
  mcTarget: string
  getToken: () => Promise<{ tunnelToken: string; expiresAt: string }>
  now?: () => number
  setTimeoutFn?: typeof setTimeout
  clearTimeoutFn?: typeof clearTimeout
  random?: () => number
}) {
  let control: Socket | null = null
  // The socket currently being dialled/registered (not yet the live control
  // connection), so goOffline can abort a connect attempt in flight.
  let pendingSocket: Socket | null = null
  let connecting: Promise<void> | null = null
  // True between goOnline() and goOffline(): governs whether a drop is
  // retried or left alone, and lets goOffline cancel a scheduled reconnect.
  let wanted = false
  let status: TunnelStatus = { state: 'offline' }
  const listeners = new Set<(s: TunnelStatus) => void>()
  // Every live player socket (relay data conn + its local MC connection), so
  // goOffline can tear them down instead of leaking them into the event loop.
  const dataConns = new Set<Socket>()
  const relay = parseAddr(deps.relayAddr)
  const target = parseAddr(deps.mcTarget)
  const now = deps.now ?? ((): number => Date.now())
  const setTimeoutFn = deps.setTimeoutFn ?? setTimeout
  const clearTimeoutFn = deps.clearTimeoutFn ?? clearTimeout
  const random = deps.random ?? Math.random

  let tokenValue: string | null = null
  let tokenExpiresAt: number | null = null
  let heartbeatTimer: ReturnType<typeof setTimeout> | null = null
  let pongDeadlineTimer: ReturnType<typeof setTimeout> | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let backoffIndex = 0

  function emit(next: TunnelStatus): void { status = next; for (const l of listeners) l(status) }

  function clearHeartbeat(): void { if (heartbeatTimer) { clearTimeoutFn(heartbeatTimer); heartbeatTimer = null } }
  function clearPongDeadline(): void { if (pongDeadlineTimer) { clearTimeoutFn(pongDeadlineTimer); pongDeadlineTimer = null } }
  function clearReconnect(): void { if (reconnectTimer) { clearTimeoutFn(reconnectTimer); reconnectTimer = null } }
  // Drop the cached token so the next attempt fetches a fresh one. Called
  // wherever the relay has told us this token does not verify: connect()
  // reuses a token that is not near expiry, and a rejected one is exactly the
  // token whose remaining lifetime says nothing about whether it works.
  function forgetToken(): void { tokenValue = null; tokenExpiresAt = null }

  function track(sock: Socket): void {
    dataConns.add(sock)
    sock.on('close', () => dataConns.delete(sock))
  }

  function openDataConn(id: bigint): void {
    const dc = new Socket()
    let backend: Socket | null = null
    track(dc)
    const cleanup = (): void => { dc.destroy(); backend?.destroy() }
    dc.on('error', (err) => {
      console.error(`[tunnel] data conn ${id} to relay failed: ${err.message}`)
      cleanup()
    })
    dc.on('close', () => backend?.destroy())
    dc.connect(relay.port, relay.host, () => {
      const msg = Buffer.alloc(13)
      Buffer.from(MAGIC).copy(msg, 0)
      msg[4] = OP_DATA_CONN
      msg.writeBigUInt64BE(id, 5)
      dc.write(msg)
      const b = new Socket()
      backend = b
      track(b)
      b.on('error', (err) => {
        console.error(`[tunnel] connection to the local Velocity proxy ${deps.mcTarget} failed: ${err.message}`)
        cleanup()
      })
      b.on('close', () => dc.destroy())
      b.connect(target.port, target.host, () => { dc.pipe(b); b.pipe(dc) })
    })
  }

  // Schedules the next attempt after a capped, jittered backoff, and
  // advances the backoff index (capped at the last step). On a successful
  // reconnect the index is reset to 0 inside connect().
  function scheduleReconnect(message: string, code?: TunnelStatus['code']): void {
    emit(code ? { state: 'reconnecting', message, code } : { state: 'reconnecting', message })
    const idx = Math.min(backoffIndex, BACKOFF_STEPS_MS.length - 1)
    const base = BACKOFF_STEPS_MS[idx]
    const jitter = 1 + BACKOFF_JITTER * (random() * 2 - 1)
    const delay = base * jitter
    backoffIndex = Math.min(backoffIndex + 1, BACKOFF_STEPS_MS.length - 1)
    reconnectTimer = setTimeoutFn(() => {
      reconnectTimer = null
      if (!wanted) return
      connecting = connect()
        .catch((err) => { if (wanted) scheduleReconnect((err as Error)?.message ?? 'reconnect failed', relayErrorCode(err)) })
        .finally(() => { connecting = null })
    }, delay)
  }

  async function connect(): Promise<void> {
    // Fetch only when there is nothing usable in hand. A reconnect must not
    // depend on the control plane being reachable: a joint deploy restarts it
    // and the relay together, so an unconditional fetch would fail every retry
    // on the token rather than on the relay — and cost a control-plane request
    // per client per backoff tick while it is down.
    let tok = tokenValue
    let exp = tokenExpiresAt
    // !Number.isFinite covers an unparseable expiresAt: an unknown expiry has
    // to mean "fetch", never "reuse indefinitely".
    if (tok === null || exp === null || !Number.isFinite(exp) || exp - now() <= REFRESH_BEFORE_EXPIRY_MS) {
      const fetched = await deps.getToken()
      if (!wanted) return // cancelled (goOffline) while fetching the token
      tok = fetched.tunnelToken
      exp = Date.parse(fetched.expiresAt)
      tokenValue = tok
      tokenExpiresAt = exp
    }
    const tb = Buffer.from(tok, 'utf8')
    if (tb.length > MAX_TOKEN_BYTES) {
      throw new Error('tunnel token is too large for the register frame')
    }

    await new Promise<void>((resolve, reject) => {
      const c = new Socket()
      pendingSocket = c
      let settled = false
      let registeredAt = 0
      let sawNewConn = false
      let buf: Buffer = Buffer.alloc(0)
      let closeInfo: { reason: number; message: string } | null = null
      // Set when WE decide the connection is dead (protocol desync, or the
      // relay stopped answering pings) rather than the remote just closing
      // it: both are worth retrying, unlike an unexplained remote close.
      let unexpectedDrop = false

      // Arm only when nothing is armed, so the deadline measures silence since
      // the FIRST unanswered ping. Re-arming on every ping would push it
      // PONG_TIMEOUT_MS further out three times per deadline (pings every 15s,
      // deadline at 60s) and it could never fire — which is the whole failure
      // this exists to catch, because a black-holed TCP connection keeps
      // accepting writes for minutes. Any frame received clears it (see the
      // 'data' handler): a pong, and an OP_NEW_CONN too, both count as
      // liveness.
      function armPongDeadline(): void {
        if (pongDeadlineTimer) return
        pongDeadlineTimer = setTimeoutFn(() => {
          pongDeadlineTimer = null
          if (control === c) { unexpectedDrop = true; c.destroy() }
        }, PONG_TIMEOUT_MS)
      }

      // The very first ping right after registering reuses the token we just
      // fetched, no refresh check needed; every later tick checks first.
      function heartbeatTick(checkRefresh: boolean): void {
        void (async () => {
          if (control !== c) return
          try {
            if (checkRefresh && tokenExpiresAt !== null && tokenExpiresAt - now() <= REFRESH_BEFORE_EXPIRY_MS) {
              try {
                const t = await deps.getToken()
                if (control !== c) return
                tokenValue = t.tunnelToken
                tokenExpiresAt = Date.parse(t.expiresAt)
              } catch (err) {
                if (control !== c) return
                // A failed refresh must not take a healthy tunnel with it. The
                // refresh starts 60s before expiry, so there are about four
                // more ticks to try again in — and since tokens are minted
                // together, a fleet refreshes together: tearing down here would
                // drop every tunnel at once over a bad minute at the control
                // plane, against a perfectly healthy relay. Only a token that
                // has actually run out leaves nothing to ping with.
                if (tokenExpiresAt === null || tokenExpiresAt - now() <= 0) throw err
                console.error(`[tunnel] token refresh failed, keeping the current token: ${(err as Error).message}`)
              }
            }
            if (control !== c || tokenValue === null) return
            c.write(encodePing(tokenValue))
            armPongDeadline()
          } catch {
            if (control === c) { unexpectedDrop = true; c.destroy() }
            return
          }
          if (control === c) heartbeatTimer = setTimeoutFn(() => heartbeatTick(true), PING_INTERVAL_MS)
        })()
      }

      c.connect(relay.port, relay.host, () => {
        pendingSocket = null
        if (!wanted) { c.destroy(); settled = true; resolve(); return }
        const frame = Buffer.alloc(7 + tb.length)
        Buffer.from(MAGIC).copy(frame, 0)
        frame[4] = OP_REGISTER
        frame.writeUInt16BE(tb.length, 5)
        tb.copy(frame, 7)
        c.write(frame)
        control = c
        registeredAt = now()
        settled = true
        backoffIndex = 0
        emit({ state: 'online' })
        heartbeatTimer = setTimeoutFn(() => heartbeatTick(false), 0)
        resolve()
      })

      c.on('data', (chunk: Buffer) => {
        buf = Buffer.concat([buf, chunk])
        let result
        try {
          result = decodeFrames(buf)
        } catch {
          unexpectedDrop = true
          c.destroy()
          return
        }
        buf = result.rest
        for (const f of result.frames) {
          if (f.kind === 'new-conn') { sawNewConn = true; clearPongDeadline(); openDataConn(f.id) }
          else if (f.kind === 'pong') { clearPongDeadline() }
          else if (f.kind === 'close') { closeInfo = { reason: f.reason, message: f.message } }
        }
      })

      c.on('error', (err) => {
        if (pendingSocket === c) pendingSocket = null
        if (!settled) {
          // Dial-phase failure (e.g. the relay refused the connection):
          // reject the connect() attempt directly.
          if (control === c) control = null
          settled = true
          reject(err)
          return
        }
        // An established connection erroring (e.g. an abrupt reset that
        // races with our own in-flight write) is just another way the
        // remote end goes away. Leave `control` alone so the 'close' event
        // that always follows can classify the drop via any close frame we
        // already decoded, or the legacy heuristic below.
        c.destroy()
      })

      c.on('close', () => {
        if (pendingSocket === c) pendingSocket = null
        if (control !== c) {
          if (!settled) { settled = true; reject(new Error('connection closed before registering')) }
          return
        }
        control = null
        clearHeartbeat()
        clearPongDeadline()

        if (closeInfo) {
          const { reason, message } = closeInfo
          if (reason === CLOSE_REPLACED || reason === CLOSE_TOKEN_REJECTED) {
            // Retrying cannot help: another session owns this wildcard, or
            // the relay will keep rejecting this token.
            wanted = false
            if (reason === CLOSE_TOKEN_REJECTED) forgetToken()
            emit({ state: 'offline', message, code: reason === CLOSE_REPLACED ? 'SESSION_REPLACED' : 'TOKEN_REJECTED' })
          } else if (wanted) {
            // Every other reason -- including one we don't recognise, so a
            // newer relay can never strand an older client -- is retryable.
            scheduleReconnect(message, reason === CLOSE_CAPACITY ? 'RELAY_FULL' : reason === CLOSE_SHUTTING_DOWN ? 'RELAY_RESTARTING' : undefined)
          } else {
            emit({ state: 'offline' })
          }
          return
        }

        if (unexpectedDrop) {
          // We gave up on this connection ourselves (protocol desync, or the
          // relay went silent past the pong deadline): worth retrying.
          if (wanted) scheduleReconnect('lost contact with the relay — reconnecting')
          else emit({ state: 'offline' })
          return
        }

        // No close frame arrived at all. The register handshake has no ack,
        // so an immediate drop with no player ever having connected reads as
        // a rejected registration -- retrying would just repeat the
        // rejection, so that case alone stops for good. Anything past that
        // grace window, with or without a socket error, is an established
        // tunnel dropping for an unexplained (almost always transient)
        // reason -- exactly what automatic reconnection exists for.
        const rejected = !sawNewConn && now() - registeredAt < REGISTER_GRACE_MS
        if (rejected) {
          wanted = false
          forgetToken()
          emit({ state: 'offline', message: 'the relay rejected the registration (token invalid or expired)', code: 'TOKEN_REJECTED' })
          return
        }
        if (wanted) scheduleReconnect('lost the connection to the relay — reconnecting')
        else emit({ state: 'offline' })
      })
    })
  }

  return {
    async goOnline(): Promise<void> {
      if (control) return
      // Guard set before the first await so a double-click cannot open (and
      // orphan) a second control connection.
      if (connecting) return connecting
      wanted = true
      clearReconnect()
      emit({ state: 'connecting' })
      connecting = connect().catch((err) => {
        wanted = false
        const code = relayErrorCode(err)
        emit(code ? { state: 'offline', message: (err as Error).message, code } : { state: 'offline', message: (err as Error).message })
        throw err
      })
      try { await connecting } finally { connecting = null }
    },
    async goOffline(): Promise<void> {
      wanted = false
      clearHeartbeat()
      clearPongDeadline()
      clearReconnect()
      pendingSocket?.destroy(); pendingSocket = null
      control?.destroy(); control = null
      for (const s of dataConns) s.destroy()
      dataConns.clear()
      emit({ state: 'offline' })
    },
    status(): TunnelStatus { return status },
    onStatus(cb: (s: TunnelStatus) => void): () => void { listeners.add(cb); return () => listeners.delete(cb) }
  }
}
