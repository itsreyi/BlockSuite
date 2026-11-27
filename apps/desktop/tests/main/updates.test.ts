import { describe, it, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { checkForUpdates } from '../../src/main/services/updates'

// A fake electron-updater: EventEmitter + the members the flow touches.
function fakeUpdater() {
  const e = new EventEmitter() as EventEmitter & {
    autoDownload: boolean
    checkForUpdates: () => Promise<unknown>
    quitAndInstall: () => void
  }
  e.autoDownload = false
  e.checkForUpdates = vi.fn(async () => ({}))
  e.quitAndInstall = vi.fn()
  return e
}

describe('checkForUpdates', () => {
  it('is a no-op when not packaged', async () => {
    const updater = fakeUpdater()
    const r = await checkForUpdates({ isPackaged: false, updater })
    expect(r).toEqual({ status: 'none', version: null })
    expect(updater.checkForUpdates).not.toHaveBeenCalled()
  })

  it('signals updating + progress and installs on downloaded (does not resolve)', async () => {
    const updater = fakeUpdater()
    updater.checkForUpdates = vi.fn(async () => {
      updater.emit('update-available', { version: '1.2.3' })
      updater.emit('download-progress', { percent: 41.6 })
      updater.emit('update-downloaded', {})
      return {}
    })
    const progress: number[] = []
    const updating: (string | null)[] = []
    let resolved = false
    void checkForUpdates({
      isPackaged: true, updater,
      onProgress: (p) => progress.push(p),
      onUpdating: (v) => updating.push(v)
    }).then(() => { resolved = true })
    await Promise.resolve() // flush microtasks
    expect(updating).toEqual(['1.2.3'])
    expect(progress).toContain(42) // rounded
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1)
    expect(updater.autoDownload).toBe(true)
    expect(resolved).toBe(false) // a successful download does not resolve — the app relaunches
  })

  it('resolves error when the download fails AFTER update-available (never strands the gate)', async () => {
    const updater = fakeUpdater()
    updater.checkForUpdates = vi.fn(async () => {
      updater.emit('update-available', { version: '1.2.3' })
      updater.emit('download-progress', { percent: 10 })
      updater.emit('error', new Error('network drop mid-download'))
      return {}
    })
    const r = await checkForUpdates({ isPackaged: true, updater })
    expect(r).toEqual({ status: 'error', version: null })
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
  })

  it('resolves none when no update is available', async () => {
    const updater = fakeUpdater()
    updater.checkForUpdates = vi.fn(async () => { updater.emit('update-not-available', {}); return {} })
    expect(await checkForUpdates({ isPackaged: true, updater })).toEqual({ status: 'none', version: null })
  })

  it('resolves error when the updater errors before any update', async () => {
    const updater = fakeUpdater()
    updater.checkForUpdates = vi.fn(async () => { updater.emit('error', new Error('feed down')); return {} })
    expect(await checkForUpdates({ isPackaged: true, updater })).toEqual({ status: 'error', version: null })
  })

  it('resolves error when checkForUpdates throws', async () => {
    const updater = fakeUpdater()
    updater.checkForUpdates = vi.fn(async () => { throw new Error('boom') })
    expect(await checkForUpdates({ isPackaged: true, updater })).toEqual({ status: 'error', version: null })
  })

  it('clears prior listeners so repeated calls do not stack them', async () => {
    const updater = fakeUpdater()
    updater.checkForUpdates = vi.fn(async () => { updater.emit('update-not-available', {}); return {} })
    await checkForUpdates({ isPackaged: true, updater })
    await checkForUpdates({ isPackaged: true, updater })
    await checkForUpdates({ isPackaged: true, updater })
    // Without removeAllListeners each call would add another set; assert bounded.
    expect(updater.listenerCount('error')).toBe(1)
    expect(updater.listenerCount('update-downloaded')).toBe(1)
  })
})
