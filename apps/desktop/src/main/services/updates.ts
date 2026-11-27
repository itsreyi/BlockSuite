import type { UpdateCheck } from '../../shared/types'

// The subset of electron-updater's autoUpdater the flow uses — kept structural
// so the flow unit-tests with a fake EventEmitter, no real Electron.
export interface AutoUpdaterLike {
  autoDownload: boolean
  on(event: string, listener: (...args: unknown[]) => void): unknown
  removeAllListeners(event?: string): unknown
  checkForUpdates(): Promise<unknown>
  quitAndInstall(): void
}

// Mandatory auto-update. The returned promise settles ONLY on a boot decision —
// "proceed" — so the boot gate can move on:
//   - not packaged / update-not-available -> { none }
//   - any error (including a failure mid-download, AFTER update-available) -> { error }
// It deliberately does NOT settle on update-available or on a successful download:
//   - update-available -> onUpdating() so the gate shows the "Updating…" screen,
//     but the boot must WAIT (the download is in flight).
//   - update-downloaded -> quitAndInstall() replaces the process, so the promise
//     never needs to resolve.
// This is what keeps a failed download from stranding the user on the updating
// screen: the error path resolves { error } and the gate falls through to login.
export async function checkForUpdates(deps: {
  isPackaged?: boolean
  updater?: AutoUpdaterLike
  onProgress?: (percent: number) => void
  onUpdating?: (version: string | null) => void
} = {}): Promise<UpdateCheck> {
  const isPackaged = deps.isPackaged ?? false
  if (!isPackaged) return { status: 'none', version: null }

  // Lazy import so tests never load electron-updater (and dev never touches it).
  const updater = deps.updater
    ?? ((await import('electron-updater')).autoUpdater as unknown as AutoUpdaterLike)
  const { onProgress, onUpdating } = deps

  // The real autoUpdater is a persistent singleton and the error-screen Retry
  // re-runs this flow — clear our previous listeners so they don't stack.
  updater.removeAllListeners()

  return new Promise<UpdateCheck>((resolve) => {
    let settled = false
    let installing = false
    const done = (r: UpdateCheck): void => { if (!settled) { settled = true; resolve(r) } }

    updater.autoDownload = true
    updater.on('update-available', (info: unknown) => {
      onUpdating?.((info as { version?: string })?.version ?? null)
    })
    updater.on('download-progress', (p: unknown) => {
      const pct = (p as { percent?: number })?.percent
      if (typeof pct === 'number' && onProgress) onProgress(Math.round(pct))
    })
    updater.on('update-downloaded', () => {
      if (installing) return
      installing = true
      try { updater.quitAndInstall() } catch { /* relaunching */ }
    })
    updater.on('update-not-available', () => done({ status: 'none', version: null }))
    updater.on('error', () => done({ status: 'error', version: null }))

    Promise.resolve(updater.checkForUpdates()).catch(() => done({ status: 'error', version: null }))
  })
}
