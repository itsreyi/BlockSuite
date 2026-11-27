import { describe, it, expect } from 'vitest'
import { parseCommandLines, formatCommandLines, withLeadingSlash } from '../../src/renderer/src/capture/policyForm'

describe('parseCommandLines', () => {
  it('splits lines, trims, drops blanks and dupes', () => {
    expect(parseCommandLines('ban\n  kick \n\nban\n')).toEqual(['ban', 'kick'])
  })
  it('returns empty for empty text', () => {
    expect(parseCommandLines('   \n  ')).toEqual([])
  })
})

describe('withLeadingSlash', () => {
  it('prepends / when omitted and keeps existing ones', () => {
    expect(withLeadingSlash(['gamemode', '/tp', ' kick '])).toEqual(['/gamemode', '/tp', '/kick'])
  })
  it('drops bare slash and dupes after normalisation', () => {
    expect(withLeadingSlash(['/', 'tp', '/tp', ''])).toEqual(['/tp'])
  })
})

describe('formatCommandLines', () => {
  it('joins with newlines', () => {
    expect(formatCommandLines(['ban', 'kick'])).toBe('ban\nkick')
  })
})
