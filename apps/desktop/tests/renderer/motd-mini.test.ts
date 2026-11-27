import { describe, it, expect } from 'vitest'
import { motdRunsToMiniMessage } from '../../src/renderer/src/components/motdMini'

describe('motdRunsToMiniMessage', () => {
  it('serializes colour + format runs to MiniMessage, resetting between runs', () => {
    expect(motdRunsToMiniMessage([
      { text: 'Hi ', color: '#55ff55' },
      { text: 'there', color: '#55ff55', bold: true }
    ])).toBe('<#55ff55>Hi <reset><#55ff55><bold>there')
  })
  it('escapes < and turns newlines into <newline>', () => {
    expect(motdRunsToMiniMessage([{ text: 'a<b\nc' }])).toBe('a\\<b<newline>c')
  })
})
