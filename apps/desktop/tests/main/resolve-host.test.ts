import { describe, it, expect, vi } from 'vitest'
import { resolveDestinationHost } from '../../src/main/velocity/resolveHost'

describe('resolveDestinationHost', () => {
  it('passes an IPv4 literal through unchanged', async () => {
    const lookupFn = vi.fn()
    expect(await resolveDestinationHost('203.0.113.9', { lookupFn })).toBe('203.0.113.9')
    expect(lookupFn).not.toHaveBeenCalled()
  })

  it('passes a valid hostname through unchanged (no lookup)', async () => {
    const lookupFn = vi.fn()
    expect(await resolveDestinationHost('mc.example.net', { lookupFn })).toBe('mc.example.net')
    expect(lookupFn).not.toHaveBeenCalled()
  })

  it('resolves an underscore hostname to its IP (Velocity would reject the name)', async () => {
    const lookupFn = vi.fn(async () => ({ address: '198.51.100.7' }))
    expect(await resolveDestinationHost('easy_parkour.aternos.me', { lookupFn })).toBe('198.51.100.7')
    expect(lookupFn).toHaveBeenCalledWith('easy_parkour.aternos.me')
  })

  it('falls back to the original host when resolution fails', async () => {
    const lookupFn = vi.fn(async () => { throw new Error('ENOTFOUND') })
    expect(await resolveDestinationHost('bad_host.invalid', { lookupFn })).toBe('bad_host.invalid')
  })
})
