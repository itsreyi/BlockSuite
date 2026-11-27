import { describe, it, expect } from 'vitest'
import { loadDesktopConfig } from '../../src/main/config'

describe('loadDesktopConfig', () => {
  it('uses dev defaults', () => {
    const c = loadDesktopConfig({})
    expect(c.controlPlaneUrl).toBe('http://localhost:8080')
    expect(c.relayAddr).toBe('127.0.0.1:25565')
  })
  it('reads overrides', () => {
    const c = loadDesktopConfig({ CONTROL_PLANE_URL: 'https://api.mineroute.net', RELAY_ADDR: '1.2.3.4:25565' })
    expect(c.controlPlaneUrl).toBe('https://api.mineroute.net')
    expect(c.relayAddr).toBe('1.2.3.4:25565')
  })
  it('defaults to production endpoints when packaged', () => {
    const c = loadDesktopConfig({}, { isPackaged: true })
    expect(c.controlPlaneUrl).toBe('https://api.mineroute.net')
    expect(c.relayAddr).toBe('mineroute.net:25565')
  })
  it('env overrides win even when packaged', () => {
    const c = loadDesktopConfig({ CONTROL_PLANE_URL: 'http://localhost:8080', RELAY_ADDR: '127.0.0.1:25565' }, { isPackaged: true })
    expect(c.controlPlaneUrl).toBe('http://localhost:8080')
    expect(c.relayAddr).toBe('127.0.0.1:25565')
  })
})

describe('loadDesktopConfig velocity fields', () => {
  it('defaults velocity settings and has no mcTarget', () => {
    const c = loadDesktopConfig({})
    expect(c.velocityPort).toBe(25577)
    expect('mcTarget' in c).toBe(false)
    // javaBin is no longer part of config — it is resolved by resolveJavaBin().
    expect('javaBin' in c).toBe(false)
  })

  it('reads velocity settings from env', () => {
    const c = loadDesktopConfig({ VELOCITY_PORT: '25580' })
    expect(c.velocityPort).toBe(25580)
  })
})
