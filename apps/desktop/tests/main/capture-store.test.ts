import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import { createCaptureStore } from '../../src/main/capture/captureStore'

const ev = (playerUuid: string, over: Partial<CaptureEventDto> = {}): CaptureEventDto => ({
  type: 'chat', playerUuid, username: playerUuid, playerIp: null, skin: null,
  occurredAt: '2026-10-23T00:00:00.000Z', message: 'hi', command: null, focused: false, ...over
} as CaptureEventDto)

describe('captureStore.clearPlayer', () => {
  let dir: string
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'capstore-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('removes only the named player and keeps the rest, persisting across reload', () => {
    const store = createCaptureStore({ dir })
    store.append(ev('alice'))
    store.append(ev('bob'))
    store.append(ev('alice', { message: 'again' }))

    store.clearPlayer('alice')
    expect(store.all().map((e) => e.playerUuid)).toEqual(['bob'])

    // A fresh store reads the persisted file: alice stays gone.
    const reopened = createCaptureStore({ dir })
    expect(reopened.all().map((e) => e.playerUuid)).toEqual(['bob'])
  })
})
