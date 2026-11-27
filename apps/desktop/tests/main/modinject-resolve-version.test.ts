import { describe, it, expect } from 'vitest'
import { resolvePayloadVersion } from '../../src/main/modinject/injectorEngine'
import { InjectError } from '../../src/main/modinject/types'

describe('resolvePayloadVersion', () => {
  it('matches an exact version', () => {
    expect(resolvePayloadVersion(['1.21.11'], ['1.21.11'])).toBe('1.21.11')
  })

  it('matches a >= constraint and picks the newest satisfying', () => {
    expect(resolvePayloadVersion(['>=1.21'], ['1.20.1', '1.21.11', '1.21.4'])).toBe('1.21.11')
  })

  it('matches a ~1.21 constraint (1.21.*)', () => {
    expect(resolvePayloadVersion(['~1.21'], ['1.21.4', '1.22.0'])).toBe('1.21.4')
  })

  it('matches a wildcard 1.21.x', () => {
    expect(resolvePayloadVersion(['1.21.x'], ['1.21.11', '1.20.0'])).toBe('1.21.11')
  })

  it('matches a space-separated AND range', () => {
    expect(resolvePayloadVersion(['>=1.21.11 <1.22'], ['1.21.4', '1.21.11', '1.22.0'])).toBe('1.21.11')
    expect(() => resolvePayloadVersion(['>=1.21.11 <1.22'], ['1.22.0'])).toThrow()
  })

  it('a bare * matches any version', () => {
    expect(resolvePayloadVersion(['*'], ['1.20.1', '1.21.11'])).toBe('1.21.11')
  })

  it('treats x as a wildcard only as a trailing segment', () => {
    expect(() => resolvePayloadVersion(['1.2x'], ['1.21.11'])).toThrow()
    expect(() => resolvePayloadVersion(['x1.21'], ['1.21.11'])).toThrow()
  })

  it('throws NoPayloadForVersion when nothing satisfies', () => {
    try {
      resolvePayloadVersion(['>=1.22'], ['1.21.11'])
      throw new Error('should have thrown')
    } catch (e) {
      expect((e as InjectError).code).toBe('NoPayloadForVersion')
    }
  })

  it('throws NoPayloadForVersion when the carrier declares no MC depends', () => {
    try {
      resolvePayloadVersion([], ['1.21.11'])
      throw new Error('should have thrown')
    } catch (e) {
      expect((e as InjectError).code).toBe('NoPayloadForVersion')
    }
  })
})
