import { describe, it, expect, beforeEach, vi } from 'vitest'

const store = new Map<string, string>()
vi.mock('electron', () => ({ app: { getPath: () => '.' } }))
vi.mock('fs', () => {
  const fsMock = {
    existsSync: (k: string) => store.has(k),
    readFileSync: (k: string) => Buffer.from(store.get(k)!),
    writeFileSync: (k: string, v: Buffer | string) => { store.set(k, v.toString()) }
  }
  return { ...fsMock, default: fsMock }
})

import { saveModinjectViewPolicy, loadModinjectViewPolicy } from '../../src/main/services/modinjectViewPolicy'
import { DEFAULT_CAPTURE_CONFIG } from '../../src/shared/capture'

const file = 'modinject-view-policy.json'

describe('mod injector view policy store', () => {
  beforeEach(() => { store.clear() })

  it('returns the default when nothing is saved', async () => {
    expect(await loadModinjectViewPolicy()).toEqual(DEFAULT_CAPTURE_CONFIG)
  })

  it('round-trips a selected policy with a command list', async () => {
    const cfg = { captureCommands: 'selected' as const, selectedCommands: ['ban', 'kick'] }
    await saveModinjectViewPolicy(cfg)
    expect(await loadModinjectViewPolicy()).toEqual(cfg)
  })

  it('normalizes selectedCommands on save (trim, dedupe, drop blanks)', async () => {
    await saveModinjectViewPolicy({ captureCommands: 'selected', selectedCommands: [' ban ', 'ban', '', 'kick'] })
    expect((await loadModinjectViewPolicy()).selectedCommands).toEqual(['ban', 'kick'])
  })

  it('falls back to all for an invalid mode on save', async () => {
    // @ts-expect-error deliberately invalid
    await saveModinjectViewPolicy({ captureCommands: 'bogus', selectedCommands: [] })
    expect((await loadModinjectViewPolicy()).captureCommands).toBe('all')
  })

  it('is stored separately from the Reverse Proxy capture config', async () => {
    await saveModinjectViewPolicy({ captureCommands: 'all_with_focus', selectedCommands: [] })
    expect(store.has(file)).toBe(true)
    expect(store.has('capture-config.json')).toBe(false)
  })

  it('returns the default on malformed JSON', async () => {
    store.set(file, '{not json')
    expect(await loadModinjectViewPolicy()).toEqual(DEFAULT_CAPTURE_CONFIG)
  })
})
