import { describe, it, expect } from 'vitest'
import { skinUrlFromTextures } from '../../src/renderer/src/capture/skin'

function textures(url: unknown): string {
  const json = JSON.stringify({ textures: { SKIN: { url } } })
  return typeof btoa === 'function' ? btoa(json) : Buffer.from(json, 'utf8').toString('base64')
}

describe('skinUrlFromTextures', () => {
  it('extracts the SKIN url from a base64 textures value', () => {
    expect(skinUrlFromTextures(textures('http://textures.minecraft.net/texture/abc')))
      .toBe('http://textures.minecraft.net/texture/abc')
  })
  it('returns an http(s) URL value unchanged (Mod Injector sends the URL)', () => {
    expect(skinUrlFromTextures('https://textures.minecraft.net/texture/abc'))
      .toBe('https://textures.minecraft.net/texture/abc')
    expect(skinUrlFromTextures('http://textures.minecraft.net/texture/abc'))
      .toBe('http://textures.minecraft.net/texture/abc')
  })
  it('returns null for empty / null / undefined', () => {
    expect(skinUrlFromTextures('')).toBeNull()
    expect(skinUrlFromTextures(null)).toBeNull()
    expect(skinUrlFromTextures(undefined)).toBeNull()
  })
  it('returns null for non-base64 / non-JSON', () => {
    expect(skinUrlFromTextures('not-base64!!')).toBeNull()
  })
  it('returns null when there is no SKIN url or it is not http', () => {
    expect(skinUrlFromTextures(textures(undefined))).toBeNull()
    expect(skinUrlFromTextures(textures('ftp://x'))).toBeNull()
  })
})
