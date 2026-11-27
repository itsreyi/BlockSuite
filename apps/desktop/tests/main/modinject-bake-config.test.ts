import { describe, it, expect } from 'vitest'
import { bakeConfig } from '../../src/main/modinject/injectorEngine'
import { readZip, writeZip, textOf, bytesOf } from '../../src/main/modinject/zip'
import { InjectError, type InjectBakeConfig } from '../../src/main/modinject/types'

const payload = () => writeZip({ 'net/foo/Class.class': bytesOf('x'), 'fabric.mod.json': bytesOf('{"id":"blocksuite_modinject"}') })
const good: InjectBakeConfig = {
  endpoint: 'wss://api.mineroute.net/modinject/stream',
  ownerToken: 'mi_abc',
  wildcard: 'reyi',
  capturePolicy: 'all',
  selectedCommands: [],
  requireConsent: true
}

describe('bakeConfig', () => {
  it('writes /modinject-config.json into the payload jar', () => {
    const out = readZip(bakeConfig(payload(), good))
    expect(out['modinject-config.json']).toBeDefined()
    const cfg = JSON.parse(textOf(out['modinject-config.json']))
    expect(cfg.endpoint).toBe(good.endpoint)
    expect(cfg.ownerToken).toBe('mi_abc')
    expect(cfg.wildcard).toBe('reyi')
    expect(cfg.requireConsent).toBe(true)
  })

  it('preserves the rest of the payload jar', () => {
    const out = readZip(bakeConfig(payload(), good))
    expect(out['net/foo/Class.class']).toBeDefined()
  })

  it('rejects a non-ws endpoint with BadConfig', () => {
    try {
      bakeConfig(payload(), { ...good, endpoint: 'https://api.mineroute.net/modinject/stream' })
      throw new Error('should have thrown')
    } catch (e) {
      expect((e as InjectError).code).toBe('BadConfig')
    }
  })

  it('rejects a blank ownerToken with BadConfig', () => {
    try {
      bakeConfig(payload(), { ...good, ownerToken: '  ' })
      throw new Error('should have thrown')
    } catch (e) {
      expect((e as InjectError).code).toBe('BadConfig')
    }
  })
})
