import { useEffect, useState } from 'react'
import type { AppLogEntry } from '../../../shared/appLog'

// Mirrors the main process app-log ring buffer (boot, ping, velocity, tunnel,
// reverse-proxy status, errors) so the Logs → App tab can show start-up activity
// for diagnosing problems. Loads the snapshot once, then appends live entries.
const CAP = 500

export interface AppLogs {
  entries: AppLogEntry[]
  // Clears the view only (the main-process ring buffer keeps mirroring; new
  // lines still arrive after a clear).
  clear: () => void
}

export function useAppLogs(): AppLogs {
  const [entries, setEntries] = useState<AppLogEntry[]>([])

  useEffect(() => {
    let cancelled = false
    let unsubscribe = (): void => {}
    void window.api.app.getLogs?.()
      .then((initial) => {
        if (cancelled) return
        setEntries(initial ?? [])
        unsubscribe = window.api.app.onLog?.((e: AppLogEntry) => {
          setEntries((prev) => {
            const next = [...prev, e]
            return next.length > CAP ? next.slice(next.length - CAP) : next
          })
        }) ?? (() => {})
      })
      .catch(() => { /* start empty */ })
    return () => { cancelled = true; unsubscribe() }
  }, [])

  return { entries, clear: () => setEntries([]) }
}
