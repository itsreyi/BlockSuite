import { describe, it, expect } from 'vitest'
import { externalUrlAllowed } from '../../src/main/services/externalLinks'

describe('externalUrlAllowed', () => {
  it('allows only https links to Block Suite pages and the Discord invite', () => {
    expect(externalUrlAllowed('https://block-suite.net/wiki/troubleshooting#conn-refused')).toBe(true)
    expect(externalUrlAllowed('https://discord.gg/8PtwWXnT5w')).toBe(true)
  })
  it('denies anything else', () => {
    expect(externalUrlAllowed('http://block-suite.net/wiki/')).toBe(false)
    expect(externalUrlAllowed('https://block-suite.net.evil.com/')).toBe(false)
    expect(externalUrlAllowed('https://evil.com/?u=https://block-suite.net')).toBe(false)
    expect(externalUrlAllowed('file:///C:/Windows/system32/calc.exe')).toBe(false)
    expect(externalUrlAllowed('javascript:alert(1)')).toBe(false)
    expect(externalUrlAllowed('not a url')).toBe(false)
  })
})
