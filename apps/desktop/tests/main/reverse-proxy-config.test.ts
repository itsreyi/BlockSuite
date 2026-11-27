import { describe, it, expect, beforeEach, vi } from 'vitest'

const store = new Map<string, string>()
let encryptionAvailable = true
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => encryptionAvailable,
    encryptString: (s: string) => Buffer.from(Buffer.from(s, 'utf8').toString('base64'), 'utf8'),
    decryptString: (b: Buffer) => Buffer.from(b.toString('utf8'), 'base64').toString('utf8')
  },
  app: { getPath: () => '.' }
}))
vi.mock('fs', () => {
  const fsMock = {
    existsSync: (k: string) => store.has(k),
    readFileSync: (k: string) => Buffer.from(store.get(k)!),
    writeFileSync: (k: string, v: Buffer | string) => { store.set(k, v.toString()) },
    rmSync: (k: string) => { store.delete(k) }
  }
  return { ...fsMock, default: fsMock }
})

import { saveReverseProxyConfig, loadReverseProxyConfig } from '../../src/main/services/reverseProxyConfig'

const cfg = {
  destinationHost: 'mc.example.net',
  destinationPort: 25565,
  forwardingMode: 'modern' as const,
  forwardingSecret: 'super-secret'
}

describe('reverse proxy config store', () => {
  beforeEach(() => { store.clear(); encryptionAvailable = true })

  it('returns null when nothing saved', async () => {
    expect(await loadReverseProxyConfig()).toBeNull()
  })

  it('round-trips config and secret', async () => {
    await saveReverseProxyConfig(cfg)
    expect(await loadReverseProxyConfig()).toEqual(cfg)
  })

  it('never writes the secret in cleartext', async () => {
    await saveReverseProxyConfig(cfg)
    const written = [...store.values()].join('\n')
    expect(written).not.toContain('super-secret')
  })

  it('handles a null secret (mode none)', async () => {
    const none = { ...cfg, forwardingMode: 'none' as const, forwardingSecret: null }
    await saveReverseProxyConfig(none)
    expect(await loadReverseProxyConfig()).toEqual(none)
  })

  it('round-trips the customization fields', async () => {
    const custom = { ...cfg, onlineMode: false, motd: 'Hello', maxPlayers: 42 }
    await saveReverseProxyConfig(custom)
    expect(await loadReverseProxyConfig()).toEqual(custom)
  })

  it('omits customization fields that are unset or invalid', async () => {
    await saveReverseProxyConfig({ ...cfg, onlineMode: undefined, motd: '', maxPlayers: 0 })
    const loaded = await loadReverseProxyConfig()
    expect(loaded).not.toHaveProperty('onlineMode')
    expect(loaded).not.toHaveProperty('motd')
    expect(loaded).not.toHaveProperty('maxPlayers')
  })

  it('drops a non-integer or negative maxPlayers on save', async () => {
    await saveReverseProxyConfig({ ...cfg, maxPlayers: -5 })
    expect(await loadReverseProxyConfig()).not.toHaveProperty('maxPlayers')
    await saveReverseProxyConfig({ ...cfg, maxPlayers: 3.5 })
    expect(await loadReverseProxyConfig()).not.toHaveProperty('maxPlayers')
  })

  it('round-trips viaEnabled and iconDataUri', async () => {
    const custom = { ...cfg, viaEnabled: true, iconDataUri: 'data:image/png;base64,AAAA' }
    await saveReverseProxyConfig(custom)
    expect(await loadReverseProxyConfig()).toEqual(custom)
  })

  it('omits viaEnabled when unset and a non-data icon', async () => {
    await saveReverseProxyConfig({ ...cfg, viaEnabled: undefined, iconDataUri: 'http://evil/x.png' })
    const loaded = await loadReverseProxyConfig()
    expect(loaded).not.toHaveProperty('viaEnabled')
    expect(loaded).not.toHaveProperty('iconDataUri')
  })

  it('round-trips onlinePlayers (0 is valid) and omits it when negative/unset', async () => {
    await saveReverseProxyConfig({ ...cfg, onlinePlayers: 0 })
    expect((await loadReverseProxyConfig())!.onlinePlayers).toBe(0)
    await saveReverseProxyConfig({ ...cfg, onlinePlayers: -3 })
    expect(await loadReverseProxyConfig()).not.toHaveProperty('onlinePlayers')
  })

  it('round-trips kickMessage (trimmed) and omits it when blank', async () => {
    await saveReverseProxyConfig({ ...cfg, kickMessage: '  <red>Banned  ' })
    expect((await loadReverseProxyConfig())!.kickMessage).toBe('<red>Banned')
    await saveReverseProxyConfig({ ...cfg, kickMessage: '   ' })
    expect(await loadReverseProxyConfig()).not.toHaveProperty('kickMessage')
  })

  it('round-trips the whitelist (deduped, blanks dropped) and its message', async () => {
    await saveReverseProxyConfig({
      ...cfg, whitelistEnabled: true, whitelist: ['Alice', ' bob ', 'alice', ''], whitelistMessage: '  <red>no  '
    })
    const loaded = (await loadReverseProxyConfig())!
    expect(loaded.whitelistEnabled).toBe(true)
    expect(loaded.whitelist).toEqual(['Alice', 'bob'])
    expect(loaded.whitelistMessage).toBe('<red>no')
  })

  it('omits an empty whitelist and blank message', async () => {
    await saveReverseProxyConfig({ ...cfg, whitelistEnabled: false, whitelist: [], whitelistMessage: '  ' })
    const loaded = await loadReverseProxyConfig()
    expect(loaded!.whitelistEnabled).toBe(false)
    expect(loaded).not.toHaveProperty('whitelist')
    expect(loaded).not.toHaveProperty('whitelistMessage')
  })
})
