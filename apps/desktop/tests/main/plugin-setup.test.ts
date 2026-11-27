import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createPluginSetup } from '../../src/main/velocity/pluginSetup'

const baseCfg = {
  destinationHost: 'd', destinationPort: 25565, forwardingMode: 'none' as const, forwardingSecret: null
}

let velocityDir: string
let jarPath: string
beforeEach(() => {
  velocityDir = mkdtempSync(join(tmpdir(), 'veldir-'))
  jarPath = join(mkdtempSync(join(tmpdir(), 'jar-')), 'plugin.jar')
  writeFileSync(jarPath, 'JARBYTES')
})
afterEach(() => { rmSync(velocityDir, { recursive: true, force: true }) })

function make(overrides: Partial<{
  resolvePluginJar: () => string | null
  getIngestToken: () => Promise<{ ingestToken: string; expiresAt: string }>
  getCaptureConfig: () => Promise<{ captureCommands: 'all' | 'selected' | 'all_with_focus'; selectedCommands: string[] }>
  ensureViaJars: () => Promise<{ id: string; path: string }[]>
}> = {}) {
  return createPluginSetup({
    api: { getIngestToken: overrides.getIngestToken ?? vi.fn(async () => ({ ingestToken: 'itok', expiresAt: 'x' })) },
    resolvePluginJar: overrides.resolvePluginJar ?? (() => jarPath),
    getCaptureConfig: overrides.getCaptureConfig ?? (async () => ({ captureCommands: 'all', selectedCommands: [] })),
    ensureViaJars: overrides.ensureViaJars ?? (async () => []),
    velocityDir,
    controlPlaneUrl: 'http://cp'
  })
}

describe('pluginSetup', () => {
  it('places the jar and writes the config with the token', async () => {
    await make().prepare(baseCfg)
    expect(readFileSync(join(velocityDir, 'plugins', 'blocksuite-plugin.jar')).toString()).toBe('JARBYTES')
    const cfg = JSON.parse(readFileSync(join(velocityDir, 'plugins', 'blocksuite', 'config.json')).toString())
    expect(cfg).toEqual({ endpoint: 'http://cp', ingestToken: 'itok', captureCommands: 'all', selectedCommands: [] })
  })

  it('writes the stored capture policy into config.json', async () => {
    await make({ getCaptureConfig: async () => ({ captureCommands: 'selected', selectedCommands: ['ban', 'kick'] }) }).prepare(baseCfg)
    const cfg = JSON.parse(readFileSync(join(velocityDir, 'plugins', 'blocksuite', 'config.json')).toString())
    expect(cfg).toEqual({ endpoint: 'http://cp', ingestToken: 'itok', captureCommands: 'selected', selectedCommands: ['ban', 'kick'] })
  })

  it('overwrites a stale jar and config', async () => {
    const s = make()
    await s.prepare(baseCfg)
    writeFileSync(jarPath, 'NEWBYTES')
    await make({ getIngestToken: vi.fn(async () => ({ ingestToken: 'itok2', expiresAt: 'x' })) }).prepare(baseCfg)
    expect(readFileSync(join(velocityDir, 'plugins', 'blocksuite-plugin.jar')).toString()).toBe('NEWBYTES')
    expect(JSON.parse(readFileSync(join(velocityDir, 'plugins', 'blocksuite', 'config.json')).toString()).ingestToken).toBe('itok2')
  })

  it('throws when the plugin jar is not available', async () => {
    await expect(make({ resolvePluginJar: () => null }).prepare(baseCfg)).rejects.toThrow(/plugin/i)
  })

  it('throws when the ingest token fetch fails', async () => {
    await expect(make({ getIngestToken: vi.fn(async () => { throw new Error('server down') }) }).prepare(baseCfg)).rejects.toThrow(/server down/)
    // config must not be left half-written with a real jar but no token
    expect(existsSync(join(velocityDir, 'plugins', 'blocksuite', 'config.json'))).toBe(false)
  })

  it('places Via jars with stable names when viaEnabled', async () => {
    const viaA = join(mkdtempSync(join(tmpdir(), 'via-')), 'ViaVersion-5.x.jar'); writeFileSync(viaA, 'VV')
    const viaB = join(mkdtempSync(join(tmpdir(), 'via-')), 'ViaBackwards-5.x.jar'); writeFileSync(viaB, 'VB')
    await make({ ensureViaJars: async () => [{ id: 'viaversion', path: viaA }, { id: 'viabackwards', path: viaB }] })
      .prepare({ ...baseCfg, viaEnabled: true })
    expect(readFileSync(join(velocityDir, 'plugins', 'viaversion.jar')).toString()).toBe('VV')
    expect(readFileSync(join(velocityDir, 'plugins', 'viabackwards.jar')).toString()).toBe('VB')
  })

  it('removes stale Via jars when disabled', async () => {
    const pluginsDir = join(velocityDir, 'plugins'); mkdirSync(pluginsDir, { recursive: true })
    writeFileSync(join(pluginsDir, 'viaversion.jar'), 'stale')
    await make().prepare({ ...baseCfg, viaEnabled: false })
    expect(existsSync(join(pluginsDir, 'viaversion.jar'))).toBe(false)
  })

  it('writes server-icon.png from iconDataUri and removes it when unset', async () => {
    const png = Buffer.from('PNGBYTES').toString('base64')
    await make().prepare({ ...baseCfg, iconDataUri: `data:image/png;base64,${png}` })
    expect(readFileSync(join(velocityDir, 'server-icon.png')).toString()).toBe('PNGBYTES')
    await make().prepare({ ...baseCfg })
    expect(existsSync(join(velocityDir, 'server-icon.png'))).toBe(false)
  })

  it('writes onlinePlayers into config.json when set', async () => {
    await make().prepare({ ...baseCfg, onlinePlayers: 250 })
    const cfg = JSON.parse(readFileSync(join(velocityDir, 'plugins', 'blocksuite', 'config.json')).toString())
    expect(cfg.onlinePlayers).toBe(250)
  })

  it('omits onlinePlayers from config.json when unset', async () => {
    await make().prepare({ ...baseCfg })
    const cfg = JSON.parse(readFileSync(join(velocityDir, 'plugins', 'blocksuite', 'config.json')).toString())
    expect(cfg).not.toHaveProperty('onlinePlayers')
  })
})
