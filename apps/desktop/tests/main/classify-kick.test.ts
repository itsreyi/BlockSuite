import { describe, it, expect } from 'vitest'
import { classifyKick, kickText } from '../../src/main/diagnose/classifyKick'

describe('kickText', () => {
  it('flattens a JSON chat component, keeping translate keys', () => {
    expect(kickText('{"text":"","extra":[{"text":"You are "},{"text":"banned"}]}')).toBe('You are banned')
    expect(kickText('{"translate":"multiplayer.disconnect.not_whitelisted"}')).toBe('multiplayer.disconnect.not_whitelisted')
    expect(kickText('"plain string"')).toBe('plain string')
  })
  it('passes plain text through and strips legacy colour codes', () => {
    expect(kickText('§cServer is §lfull')).toBe('Server is full')
  })
})

describe('classifyKick', () => {
  const cases: [string, string][] = [
    ['This server requires you to connect with Velocity.', 'NEEDS_MODERN_FORWARDING'],
    ['Unable to verify player details', 'MODERN_SECRET_MISMATCH'],
    ['If you wish to use IP forwarding, please enable it in your BungeeCord config as well!', 'NEEDS_LEGACY_FORWARDING'],
    ['Unknown data in login hostname, did you forget to enable BungeeCord in spigot.yml?', 'FORWARDING_UNEXPECTED'],
    ['Your server did not send a forwarding request to the proxy. Make sure the server is configured for Velocity forwarding.', 'FORWARDING_UNEXPECTED'],
    ['Failed to verify username!', 'SERVER_ONLINE_MODE'],
    ['multiplayer.disconnect.unverified_username', 'SERVER_ONLINE_MODE'],
    ['multiplayer.disconnect.not_whitelisted', 'NOT_WHITELISTED'],
    ['You are not whitelisted on this server!', 'NOT_WHITELISTED'],
    ['multiplayer.disconnect.banned', 'BANNED'],
    ['You are banned from this server.', 'BANNED'],
    ['The server is full!', 'SERVER_FULL'],
    ['multiplayer.disconnect.server_full', 'SERVER_FULL'],
    ['Outdated client! Please use 1.21.4', 'VERSION_MISMATCH'],
    ['multiplayer.disconnect.incompatible', 'VERSION_MISMATCH'],
    ['Connection throttled! Please wait before reconnecting.', 'THROTTLED'],
    ['This server has mods that require FML/Forge to be installed on the client.', 'MODDED_SERVER'],
    ['[BungeeGuard] Invalid token', 'ANTI_PROXY'],
    ['Please disable your VPN or proxy', 'ANTI_PROXY'],
    ['See you tomorrow, server restarting', 'KICKED_OTHER'],
    ['', 'KICKED_OTHER']
  ]
  for (const [text, code] of cases) {
    it(`${JSON.stringify(text)} -> ${code}`, () => expect(classifyKick(text)).toBe(code))
  }
})
