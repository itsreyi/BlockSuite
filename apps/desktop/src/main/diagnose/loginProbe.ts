import { Socket } from 'node:net'
import { randomBytes } from 'node:crypto'
import { buildLoginHandshake, buildLoginStart, readLoginPacket, FALLBACK_PROTOCOL } from './loginCodec'

export type ProbeOutcome =
  | { kind: 'disconnect'; reason: string }
  | { kind: 'online-mode' }
  | { kind: 'accepted' }
  | { kind: 'plugin'; channel: string }
  | { kind: 'inconclusive'; detail: string }

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
export function probeName(rand: () => number = Math.random): string {
  let s = 'steve'
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length)]
  return s
}

// One test login: handshake + Login Start, read the server's first decisive
// answer, close. Never answers encryption or acknowledges login, so on modern
// servers the probe never enters the world.
export function runLoginProbe(
  host: string, port: number, protocol: number | null,
  opts: { timeoutMs?: number; name?: string } = {}
): Promise<ProbeOutcome> {
  const proto = protocol !== null && protocol > 0 ? protocol : FALLBACK_PROTOCOL
  const timeoutMs = opts.timeoutMs ?? 3000
  return new Promise((resolve) => {
    const sock = new Socket()
    let acc = Buffer.alloc(0)
    let settled = false
    const done = (o: ProbeOutcome): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      sock.destroy()
      resolve(o)
    }
    const timer = setTimeout(() => done({ kind: 'inconclusive', detail: 'no answer to the test login' }), timeoutMs)
    sock.on('error', (err) => done({ kind: 'inconclusive', detail: err.message }))
    sock.on('close', () => done({ kind: 'inconclusive', detail: 'the server closed the connection without answering' }))
    sock.on('data', (chunk: Buffer) => {
      acc = Buffer.concat([acc, chunk])
      for (;;) {
        let r: ReturnType<typeof readLoginPacket>
        try { r = readLoginPacket(acc, false) } catch (err) { done({ kind: 'inconclusive', detail: (err as Error).message }); return }
        if (!r) return
        acc = acc.subarray(r.consumed)
        const p = r.packet
        // Compression is only switched on for a login the server accepts, so it
        // is already the answer; reading on would mean decompressing data a
        // hostile server controls.
        if (p.kind === 'compression') return done({ kind: 'accepted' })
        if (p.kind === 'disconnect') return done({ kind: 'disconnect', reason: p.reason })
        if (p.kind === 'encryption') return done({ kind: 'online-mode' })
        if (p.kind === 'success') return done({ kind: 'accepted' })
        if (p.kind === 'plugin') return done({ kind: 'plugin', channel: p.channel })
        return done({ kind: 'inconclusive', detail: `unexpected login packet 0x${p.id.toString(16)}` })
      }
    })
    sock.connect(port, host, () => {
      sock.write(Buffer.concat([
        buildLoginHandshake(host, port, proto),
        buildLoginStart(opts.name ?? probeName(), proto, randomBytes(16))
      ]))
    })
  })
}
