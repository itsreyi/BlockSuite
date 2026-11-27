export interface VelocityProcess {
  stdout: { on(ev: 'data', cb: (b: Buffer) => void): void }
  // Velocity reads console commands from stdin; the app drives commands (e.g.
  // kicking a player) by writing a line here. null when the process was spawned
  // without a stdin pipe (never, in production, but keeps tests simple).
  stdin?: { write(chunk: string): void } | null
  on(ev: 'exit', cb: (code: number | null) => void): void
  on(ev: 'error', cb: (err: Error) => void): void
  kill(signal?: string): void
}
export type Spawner = (cmd: string, args: string[], opts: { cwd: string }) => VelocityProcess

// Velocity prints "Done (<elapsed>s)!" when ready. The elapsed number is
// locale-formatted by the JVM (e.g. "0.8" on en, "0,8" on it), so match only
// the locale-independent "Done (" prefix rather than the number's format.
import { StringDecoder } from 'node:string_decoder'

const DEFAULT_READY = /Done \(/
const DEFAULT_READY_TIMEOUT_MS = 60_000
const FORCE_KILL_AFTER_MS = 10_000

export function createVelocityService(deps: {
  spawn: Spawner
  javaBin: string
  resolveJar: () => string | null
  cwd: string
  readyTimeoutMs?: number
  readyPattern?: RegExp
  setTimeoutFn?: typeof setTimeout
  clearTimeoutFn?: typeof clearTimeout
}) {
  const readyPattern = deps.readyPattern ?? DEFAULT_READY
  const readyTimeoutMs = deps.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS
  const setTimeoutFn = deps.setTimeoutFn ?? setTimeout
  const clearTimeoutFn = deps.clearTimeoutFn ?? clearTimeout

  // `current` is the spawned process from the moment it is spawned until it
  // exits — NOT only once ready — so stop() can always terminate it. `ready`
  // gates running(). `starting` lets a second start() await the first instead
  // of spawning again.
  let current: VelocityProcess | null = null
  let ready = false
  let starting: Promise<void> | null = null
  const exitListeners = new Set<(code: number | null) => void>()

  // Every stdout line, split across chunk boundaries, for the log parser and
  // the Copy-report tail.
  const TAIL_MAX = 200
  const lineListeners = new Set<(line: string) => void>()
  let tailBuf: string[] = []
  let partial = ''
  const pushLines = (chunk: string): void => {
    const parts = (partial + chunk).split('\n')
    partial = parts.pop() ?? ''
    for (const raw of parts) {
      const line = raw.replace(/\r$/, '')
      tailBuf.push(line)
      if (tailBuf.length > TAIL_MAX) tailBuf = tailBuf.slice(-TAIL_MAX)
      for (const l of lineListeners) l(line)
    }
  }

  return {
    start(): Promise<void> {
      if (current) return starting ?? Promise.resolve()
      let settled = false
      const jar = deps.resolveJar()
      if (!jar) return Promise.reject(new Error('no Velocity jar available'))
      const p = deps.spawn(deps.javaBin, ['-jar', jar], { cwd: deps.cwd })
      current = p
      ready = false
      partial = ''
      const decoder = new StringDecoder('utf8')
      // Ready detection looks at the tail of the previous chunk too, so a
      // marker split across two chunks still counts.
      let carry = ''
      p.stdout.on('data', (b: Buffer) => pushLines(decoder.write(b)))
      starting = new Promise<void>((resolve, reject) => {
        const timer = setTimeoutFn(() => {
          if (settled) return
          settled = true
          try { p.kill('SIGKILL') } catch { /* noop */ }
          if (current === p) current = null
          starting = null
          reject(new Error(`Velocity did not become ready within ${readyTimeoutMs}ms`))
        }, readyTimeoutMs)

        p.stdout.on('data', (b: Buffer) => {
          if (settled) return
          const text = carry + b.toString('latin1')
          carry = text.slice(-32)
          if (readyPattern.test(text)) {
            settled = true
            ready = true
            clearTimeoutFn(timer)
            starting = null
            resolve()
          }
        })
        // A missing or broken Java binary surfaces as a spawn 'error' event,
        // never as 'exit': without this handler it would be thrown.
        p.on('error', (err: Error) => {
          if (current === p) current = null
          ready = false
          if (settled) return
          settled = true
          clearTimeoutFn(timer)
          starting = null
          reject(Object.assign(new Error(`Java could not start: ${err.message}`), { code: 'JAVA_MISSING' }))
        })
        p.on('exit', (code) => {
          for (const l of exitListeners) l(code)
          if (current === p) current = null
          ready = false
          if (!settled) {
            settled = true
            clearTimeoutFn(timer)
            starting = null
            reject(new Error(`Velocity exited before ready (code ${code})`))
          }
        })
      })
      return starting
    },
    stop(): Promise<void> {
      const p = current
      if (!p) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const force = setTimeoutFn(() => { try { p.kill('SIGKILL') } catch { /* noop */ } }, FORCE_KILL_AFTER_MS)
        p.on('exit', () => { clearTimeoutFn(force); resolve() })
        try { p.kill('SIGTERM') } catch { clearTimeoutFn(force); if (current === p) current = null; resolve() }
      })
    },
    running(): boolean { return current !== null && ready },
    // Write a single console command line to the running Velocity's stdin.
    // Returns false when Velocity isn't ready or has no stdin pipe.
    sendConsole(line: string): boolean {
      if (!current || !ready || !current.stdin) return false
      try { current.stdin.write(line.endsWith('\n') ? line : `${line}\n`); return true } catch { return false }
    },
    onExit(cb: (code: number | null) => void): () => void { exitListeners.add(cb); return () => exitListeners.delete(cb) },
    onLine(cb: (line: string) => void): () => void { lineListeners.add(cb); return () => lineListeners.delete(cb) },
    tail(): string[] { return [...tailBuf] }
  }
}
