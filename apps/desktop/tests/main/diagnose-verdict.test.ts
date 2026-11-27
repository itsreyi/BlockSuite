import { describe, it, expect } from 'vitest'
import { loginVerdict } from '../../src/main/diagnose/verdict'

const codes = (ds: { code: string; severity: string }[]): string[] => ds.map((d) => `${d.code}:${d.severity}`)

describe('loginVerdict', () => {
  it('online mode is always an error', () => {
    expect(codes(loginVerdict({ kind: 'online-mode' }, 'none'))).toEqual(['SERVER_ONLINE_MODE:error'])
    expect(codes(loginVerdict({ kind: 'online-mode' }, 'modern'))).toEqual(['SERVER_ONLINE_MODE:error'])
  })
  it('velocity plugin request: fine with Modern, an error otherwise', () => {
    expect(loginVerdict({ kind: 'plugin', channel: 'velocity:player_info' }, 'modern')).toEqual([])
    expect(codes(loginVerdict({ kind: 'plugin', channel: 'velocity:player_info' }, 'none'))).toEqual(['NEEDS_MODERN_FORWARDING:error'])
  })
  it('forge channels mean a modded server', () => {
    expect(codes(loginVerdict({ kind: 'plugin', channel: 'fml:loginwrapper' }, 'none'))).toEqual(['MODDED_SERVER:error'])
  })
  it('bungeecord kick: fine with Legacy, an error otherwise', () => {
    const k = { kind: 'disconnect' as const, reason: '{"text":"If you wish to use IP forwarding, please enable it in your BungeeCord config as well!"}' }
    expect(loginVerdict(k, 'legacy')).toEqual([])
    expect(codes(loginVerdict(k, 'none'))).toEqual(['NEEDS_LEGACY_FORWARDING:error'])
  })
  it('accepted: fine with None, error with Modern, warning with Legacy', () => {
    expect(loginVerdict({ kind: 'accepted' }, 'none')).toEqual([])
    expect(codes(loginVerdict({ kind: 'accepted' }, 'modern'))).toEqual(['FORWARDING_UNEXPECTED:error'])
    expect(codes(loginVerdict({ kind: 'accepted' }, 'legacy'))).toEqual(['FORWARDING_UNEXPECTED:warning'])
  })
  it('a whitelist or ban on the test name is information, never a blocker', () => {
    expect(codes(loginVerdict({ kind: 'disconnect', reason: '{"translate":"multiplayer.disconnect.not_whitelisted"}' }, 'none'))).toEqual(['NOT_WHITELISTED:info'])
    expect(codes(loginVerdict({ kind: 'disconnect', reason: '"You are banned from this server."' }, 'none'))).toEqual(['BANNED:info'])
  })
  it('an unknown kick is shown with its text as a warning', () => {
    const ds = loginVerdict({ kind: 'disconnect', reason: '"closed for maintenance"' }, 'none')
    expect(codes(ds)).toEqual(['KICKED_OTHER:warning'])
    expect(ds[0]!.detail).toBe('closed for maintenance')
  })
  it('an inconclusive probe is a warning, never an error', () => {
    expect(codes(loginVerdict({ kind: 'inconclusive', detail: 'timeout' }, 'none'))).toEqual(['LOGIN_CHECK_INCONCLUSIVE:warning'])
  })
})

describe('loginVerdict keyword kicks (minor fix)', () => {
  it('a custom kick mentioning proxy, vpn or forge warns instead of blocking', () => {
    expect(codes(loginVerdict({ kind: 'disconnect', reason: '"No VPN allowed"' }, 'none'))).toEqual(['ANTI_PROXY:warning'])
    expect(codes(loginVerdict({ kind: 'disconnect', reason: '"Install Forge to play here"' }, 'none'))).toEqual(['MODDED_SERVER:warning'])
  })
})
