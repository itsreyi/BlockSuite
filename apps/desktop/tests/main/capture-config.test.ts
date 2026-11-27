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

import { saveCaptureConfig, loadCaptureConfig } from '../../src/main/services/captureConfig'
import { DEFAULT_CAPTURE_CONFIG } from '../../src/shared/capture'

const file = 'capture-config.json'

describe('capture config store', () => {
  beforeEach(() => { store.clear() })

  it('returns the default when nothing is saved', async () => {
    expect(await loadCaptureConfig()).toEqual(DEFAULT_CAPTURE_CONFIG)
  })

  it('round-trips a selected policy with a command list', async () => {
    const cfg = { captureCommands: 'selected' as const, selectedCommands: ['ban', 'kick'] }
    await saveCaptureConfig(cfg)
    expect(await loadCaptureConfig()).toEqual(cfg)
  })

  it('normalizes selectedCommands on save (trim, dedupe, drop blanks)', async () => {
    await saveCaptureConfig({ captureCommands: 'selected', selectedCommands: [' ban ', 'ban', '', 'kick'] })
    expect((await loadCaptureConfig()).selectedCommands).toEqual(['ban', 'kick'])
  })

  it('falls back to all for an invalid mode on save', async () => {
    // @ts-expect-error deliberately invalid
    await saveCaptureConfig({ captureCommands: 'bogus', selectedCommands: [] })
    expect((await loadCaptureConfig()).captureCommands).toBe('all')
  })

  it('returns the default on malformed JSON', async () => {
    store.set(file, '{not json')
    expect(await loadCaptureConfig()).toEqual(DEFAULT_CAPTURE_CONFIG)
  })

  it('returns the default when captureCommands is not a valid mode', async () => {
    store.set(file, JSON.stringify({ captureCommands: 'nope', selectedCommands: [] }))
    expect(await loadCaptureConfig()).toEqual(DEFAULT_CAPTURE_CONFIG)
  })

  it('returns the default when selectedCommands is not a string array', async () => {
    store.set(file, JSON.stringify({ captureCommands: 'all', selectedCommands: [1, 2] }))
    expect(await loadCaptureConfig()).toEqual(DEFAULT_CAPTURE_CONFIG)
  })
})
