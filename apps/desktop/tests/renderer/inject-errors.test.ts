import { describe, it, expect } from 'vitest'
import { friendlyInjectError, INJECT_MESSAGES } from '../../src/renderer/src/components/injectErrors'

describe('friendlyInjectError', () => {
  it('maps each known InjectError code to its friendly message', () => {
    for (const code of Object.keys(INJECT_MESSAGES)) {
      expect(friendlyInjectError(`${code}: raw engine detail`)).toBe(INJECT_MESSAGES[code])
    }
  })

  it('falls back to the raw message for an unknown code', () => {
    expect(friendlyInjectError('Something: went wrong')).toBe('Something: went wrong')
    expect(friendlyInjectError('no colon here')).toBe('no colon here')
  })
})
