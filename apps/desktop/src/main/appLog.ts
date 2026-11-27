import type { AppLogEntry, AppLogLevel } from '../shared/appLog'

// A bounded in-memory buffer of app log lines for the renderer's Logs → App tab,
// so a user can see boot/ping/velocity/tunnel activity and errors to diagnose
// start-up problems. It mirrors the main process's console output (so existing
// console.log/warn/error land here) and takes explicit lines via log().
export interface AppLog {
  all(): AppLogEntry[]
  log(level: AppLogLevel, message: string): void
  onEntry(cb: (e: AppLogEntry) => void): () => void
}

function fmt(a: unknown): string {
  if (typeof a === 'string') return a
  if (a instanceof Error) return a.message
  try { return JSON.stringify(a) } catch { return String(a) }
}

export function createAppLog(opts: { cap?: number } = {}): AppLog {
  const cap = opts.cap ?? 500
  const entries: AppLogEntry[] = []
  const listeners = new Set<(e: AppLogEntry) => void>()

  const push = (level: AppLogLevel, message: string): void => {
    const e: AppLogEntry = { time: new Date().toISOString(), level, message }
    entries.push(e)
    if (entries.length > cap) entries.shift()
    for (const l of listeners) { try { l(e) } catch { /* noop */ } }
  }

  // Mirror console output so pre-existing logs (boot, errors, tunnel) show up too.
  const patch = (method: 'log' | 'info' | 'warn' | 'error', level: AppLogLevel): void => {
    const orig = console[method].bind(console)
    console[method] = (...args: unknown[]): void => {
      orig(...args)
      push(level, args.map(fmt).join(' '))
    }
  }
  patch('log', 'info')
  patch('info', 'info')
  patch('warn', 'warn')
  patch('error', 'error')

  return {
    all: () => entries.slice(),
    log: (level, message) => push(level, message),
    onEntry: (cb) => { listeners.add(cb); return () => { listeners.delete(cb) } }
  }
}
