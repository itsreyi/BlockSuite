import { describe, it, expect } from 'vitest'
import { renderVelocityConfig, tomlBasicString } from '../../src/main/velocity/tomlConfig'

const base = { destinationHost: 'mc.example.net', destinationPort: 25565 }

describe('renderVelocityConfig', () => {
  it('binds to the internal port', () => {
    const { toml } = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null }, { bindPort: 25577 })
    expect(toml).toContain('bind = "127.0.0.1:25577"')
  })

  it('defaults online-mode to true when unset, and sets config-version', () => {
    const { toml } = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null }, { bindPort: 25577 })
    expect(toml).toContain('online-mode = true')
    expect(toml).toContain('config-version = "2.7"')
  })

  it('registers the destination as the only try-server', () => {
    const { toml } = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null }, { bindPort: 25577 })
    expect(toml).toContain('destination = "mc.example.net:25565"')
    expect(toml).toContain('try = ["destination"]')
  })

  it('emits an empty [forced-hosts] so Velocity default forced-hosts do not fail validation', () => {
    const { toml } = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null }, { bindPort: 25577 })
    expect(toml).toContain('[forced-hosts]')
    // no phantom default hosts
    expect(toml).not.toContain('example.com')
  })

  it('maps forwarding modes to Velocity values', () => {
    expect(renderVelocityConfig({ ...base, forwardingMode: 'none', forwardingSecret: null }, { bindPort: 1 }).toml)
      .toContain('player-info-forwarding-mode = "none"')
    expect(renderVelocityConfig({ ...base, forwardingMode: 'legacy', forwardingSecret: 's' }, { bindPort: 1 }).toml)
      .toContain('player-info-forwarding-mode = "legacy"')
    expect(renderVelocityConfig({ ...base, forwardingMode: 'modern', forwardingSecret: 's' }, { bindPort: 1 }).toml)
      .toContain('player-info-forwarding-mode = "modern"')
  })

  it('returns the secret only for modes that need it', () => {
    expect(renderVelocityConfig({ ...base, forwardingMode: 'none', forwardingSecret: null }, { bindPort: 1 }).secret)
      .toBeNull()
    expect(renderVelocityConfig({ ...base, forwardingMode: 'modern', forwardingSecret: 'abc' }, { bindPort: 1 }).secret)
      .toBe('abc')
  })

  it('throws when a secret is required but missing', () => {
    expect(() => renderVelocityConfig({ ...base, forwardingMode: 'modern', forwardingSecret: null }, { bindPort: 1 }))
      .toThrow(/secret required/)
  })

  it('enables haproxy-protocol so Velocity reads the real client IP from the PROXY header', () => {
    const { toml } = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null }, { bindPort: 25577 })
    expect(toml).toContain('[advanced]')
    expect(toml).toContain('haproxy-protocol = true')
  })
})

describe('tomlBasicString', () => {
  it('escapes backslashes and quotes and strips newlines', () => {
    expect(tomlBasicString('a\\b"c')).toBe('a\\\\b\\"c')
    expect(tomlBasicString('line1\nline2')).toBe('line1 line2')
  })
  it('strips other C0 control characters (invalid raw in a TOML basic string)', () => {
    expect(tomlBasicString('a\u0000b\u0007c\u001Fd\u007Fe')).toBe('abcde')
  })
  it('leaves plain text unchanged', () => {
    expect(tomlBasicString('Welcome!')).toBe('Welcome!')
  })
})

describe('renderVelocityConfig customization', () => {
  it('renders online-mode = false when disabled', () => {
    const { toml } = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null, onlineMode: false }, { bindPort: 1 })
    expect(toml).toContain('online-mode = false')
  })
  it('renders an escaped motd only when non-empty', () => {
    const withMotd = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null, motd: 'Hi "there"' }, { bindPort: 1 }).toml
    expect(withMotd).toContain('motd = "Hi \\"there\\""')
    const noMotd = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null, motd: '' }, { bindPort: 1 }).toml
    expect(noMotd).not.toContain('motd =')
  })
  it('renders show-max-players only for a positive integer', () => {
    const withMax = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null, maxPlayers: 50 }, { bindPort: 1 }).toml
    expect(withMax).toContain('show-max-players = 50')
    const zero = renderVelocityConfig(
      { ...base, forwardingMode: 'none', forwardingSecret: null, maxPlayers: 0 }, { bindPort: 1 }).toml
    expect(zero).not.toContain('show-max-players')
  })
})
