import { describe, it, expect } from 'vitest'
import type { ModinjectTokenSummary } from '@blocksuite2/contracts'
import type { InjectLog } from '../../src/shared/modinjectInjectLog'
import { partitionMods } from '../../src/renderer/src/components/modinjectMods'

const tok = (over: Partial<ModinjectTokenSummary> & Pick<ModinjectTokenSummary, 'id'>): ModinjectTokenSummary => ({
  wildcard: 'reyi', label: null, createdAt: '2026-10-13T00:00:00Z', revokedAt: null, ...over
})

describe('partitionMods', () => {
  it('splits active and revoked, newest first', () => {
    const tokens = [
      tok({ id: 'a', createdAt: '2026-10-10T00:00:00Z' }),
      tok({ id: 'b', createdAt: '2026-10-12T00:00:00Z' }),
      tok({ id: 'r', createdAt: '2026-10-09T00:00:00Z', revokedAt: '2026-10-11T00:00:00Z' })
    ]
    const { active, revoked } = partitionMods(tokens, { records: {}, hidden: [] })
    expect(active.map((m) => m.id)).toEqual(['b', 'a'])
    expect(revoked.map((m) => m.id)).toEqual(['r'])
  })

  it('enriches name/version/icon from the local log and marks known', () => {
    const log: InjectLog = { records: { a: { tokenId: 'a', name: 'HoloScreen', version: '1.21.11', label: 'friends', iconDataUri: 'data:image/png;base64,xxx', injectedAt: 't' } }, hidden: [] }
    const [m] = partitionMods([tok({ id: 'a', label: 'friends' })], log).active
    expect(m).toMatchObject({ name: 'HoloScreen', version: '1.21.11', iconDataUri: 'data:image/png;base64,xxx', known: true })
  })

  it('falls back to label then a generic name when there is no local record', () => {
    const withLabel = partitionMods([tok({ id: 'a', label: 'friends' })], { records: {}, hidden: [] }).active[0]
    expect(withLabel).toMatchObject({ name: 'friends', version: null, known: false })
    const noLabel = partitionMods([tok({ id: 'a', label: null })], { records: {}, hidden: [] }).active[0]
    expect(noLabel.name).toBe('Unknown mod')
  })

  it('hides tokens the owner deleted from memory', () => {
    const { active } = partitionMods([tok({ id: 'a' }), tok({ id: 'b' })], { records: {}, hidden: ['a'] })
    expect(active.map((m) => m.id)).toEqual(['b'])
  })
})
