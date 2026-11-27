import { Socket } from 'node:net'
import type { DestinationStatus } from '../../shared/mcping'
import { buildHandshake, buildStatusRequest, parseStatusResponse, flattenMotd, parseMotd } from './protocol'

const DEFAULT_TIMEOUT_MS = 7000

export function errnoKind(err: unknown): DestinationStatus['errorKind'] {
  const code = (err as NodeJS.ErrnoException | null)?.code
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'EAI_NONAME') return 'dns'
  if (code === 'ECONNREFUSED') return 'refused'
  if (code === 'ETIMEDOUT') return 'timeout'
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return 'unreachable'
  return 'closed'
}

export function pingDestination(
  host: string,
  port: number,
  opts: {
    connect?: (host: string, port: number) => Socket
    timeoutMs?: number
    now?: () => number
  } = {}
): Promise<DestinationStatus> {
  const connect = opts.connect ?? ((h, p) => new Socket().connect(p, h))
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const now = opts.now ?? Date.now

  const unreachable = (error: string, errorKind: DestinationStatus['errorKind']): DestinationStatus => ({
    reachable: false, latencyMs: null, motd: null, motdRuns: null, playersOnline: null,
    playersMax: null, favicon: null, version: null, error, errorKind, protocol: null, modded: false
  })

  return new Promise((resolve) => {
    let settled = false
    let t0 = 0
    let acc = Buffer.alloc(0)
    let sock: Socket
    try {
      sock = connect(host, port)
    } catch (err) {
      resolve(unreachable(err instanceof Error ? err.message : 'connect failed', errnoKind(err)))
      return
    }

    const done = (result: DestinationStatus): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { sock.destroy() } catch { /* noop */ }
      resolve(result)
    }
    const timer = setTimeout(() => done(unreachable('timeout', 'timeout')), timeoutMs)

    sock.on('connect', () => {
      t0 = now()
      try {
        sock.write(buildHandshake(host, port))
        sock.write(buildStatusRequest())
      } catch (err) {
        done(unreachable(err instanceof Error ? err.message : 'write failed', 'closed'))
      }
    })
    sock.on('data', (chunk: Buffer) => {
      acc = Buffer.concat([acc, chunk])
      let parsed: { json: string; consumed: number } | null
      try { parsed = parseStatusResponse(acc) }
      catch (err) { done(unreachable(err instanceof Error ? err.message : 'bad response', 'not-minecraft')); return }
      if (!parsed) return
      const latencyMs = now() - t0
      try {
        const j = JSON.parse(parsed.json) as {
          description?: unknown
          players?: { online?: number; max?: number }
          favicon?: unknown
          version?: { name?: unknown; protocol?: unknown }
          forgeData?: unknown
          modinfo?: unknown
        }
        done({
          reachable: true,
          latencyMs,
          motd: flattenMotd(j.description),
          motdRuns: parseMotd(j.description),
          playersOnline: typeof j.players?.online === 'number' ? j.players.online : null,
          playersMax: typeof j.players?.max === 'number' ? j.players.max : null,
          favicon: typeof j.favicon === 'string' && j.favicon.startsWith('data:image/') ? j.favicon : null,
          version: typeof j.version?.name === 'string' ? j.version.name : null,
          error: null,
          errorKind: null,
          protocol: typeof j.version?.protocol === 'number' ? j.version.protocol : null,
          modded: j.forgeData !== undefined || j.modinfo !== undefined
        })
      } catch {
        done(unreachable('invalid status response', 'not-minecraft'))
      }
    })
    sock.on('error', (err: Error) => done(unreachable(err.message, errnoKind(err))))
    sock.on('close', () => done(unreachable('connection closed', acc.length > 0 ? 'not-minecraft' : 'closed')))
  })
}
