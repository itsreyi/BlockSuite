import { describe, it, expect } from 'vitest'
import { computeChallenge, sha256Base64Url, randomVerifier } from '../../src/main/auth/pkce'

describe('desktop pkce', () => {
  it('challenge is base64url sha256 of verifier, no padding', () => {
    const v = 'verifier-123'
    expect(computeChallenge(v)).toBe(sha256Base64Url(v))
    expect(computeChallenge(v)).not.toMatch(/[+/=]/)
  })
  it('randomVerifier is 64 hex chars and unique', () => {
    const a = randomVerifier(); const b = randomVerifier()
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(a).not.toBe(b)
  })
})
