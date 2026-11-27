import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'node:events'

const requests: string[] = []
let nextResponse: { status: number; body: string } | 'error' = { status: 200, body: '' }

vi.mock('electron', () => ({
  net: {
    request: (url: string) => {
      requests.push(url)
      const req = new EventEmitter() as EventEmitter & { end: () => void; abort: () => void }
      req.abort = () => undefined
      req.end = () => {
        const r = nextResponse
        setImmediate(() => {
          if (r === 'error') { req.emit('error', new Error('boom')); return }
          const res = new EventEmitter() as EventEmitter & { statusCode: number }
          res.statusCode = r.status
          req.emit('response', res)
          res.emit('data', Buffer.from(r.body))
          res.emit('end')
        })
      }
      return req
    }
  }
}))

import { resolveSkinUrl, NEGATIVE_TTL_MS } from '../../src/main/capture/skinResolve'

const SKIN = 'https://textures.minecraft.net/texture/abc123'
const profile = (textures: unknown): string =>
  JSON.stringify({
    id: 'x',
    name: 'Steve',
    properties: [{ name: 'textures', value: Buffer.from(JSON.stringify(textures)).toString('base64') }]
  })

let n = 0
const uuid = (): string => `00000000-0000-0000-0000-${String(++n).padStart(12, '0')}`

beforeEach(() => { requests.length = 0 })

describe('resolveSkinUrl', () => {
  it('parses the Mojang profile to the SKIN url and strips dashes', async () => {
    nextResponse = { status: 200, body: profile({ textures: { SKIN: { url: SKIN } } }) }
    const id = uuid()
    expect(await resolveSkinUrl(id)).toBe(SKIN)
    expect(requests[0]).toBe(`https://sessionserver.mojang.com/session/minecraft/profile/${id.replace(/-/g, '')}`)
  })
  it('caches a successful lookup per uuid', async () => {
    nextResponse = { status: 200, body: profile({ textures: { SKIN: { url: SKIN } } }) }
    const id = uuid()
    await resolveSkinUrl(id)
    await resolveSkinUrl(id)
    expect(requests).toHaveLength(1)
  })
  it('returns null on non-200', async () => {
    nextResponse = { status: 429, body: '' }
    expect(await resolveSkinUrl(uuid())).toBeNull()
  })
  it('returns null when textures are missing', async () => {
    nextResponse = { status: 200, body: JSON.stringify({ properties: [] }) }
    expect(await resolveSkinUrl(uuid())).toBeNull()
    nextResponse = { status: 200, body: profile({ textures: {} }) }
    expect(await resolveSkinUrl(uuid())).toBeNull()
  })
  it('returns null on malformed JSON and on network error', async () => {
    nextResponse = { status: 200, body: 'not json' }
    expect(await resolveSkinUrl(uuid())).toBeNull()
    nextResponse = 'error'
    expect(await resolveSkinUrl(uuid())).toBeNull()
  })
  it('dedupes concurrent lookups for the same uuid into one request', async () => {
    nextResponse = { status: 200, body: profile({ textures: { SKIN: { url: SKIN } } }) }
    const id = uuid()
    const [a, b, c] = await Promise.all([resolveSkinUrl(id), resolveSkinUrl(id), resolveSkinUrl(id)])
    expect([a, b, c]).toEqual([SKIN, SKIN, SKIN])
    expect(requests).toHaveLength(1)
  })
  it('retries a transient failure only after the negative TTL', async () => {
    const id = uuid()
    let now = 1_000_000
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => now)
    try {
      nextResponse = { status: 429, body: '' }
      expect(await resolveSkinUrl(id)).toBeNull()
      expect(requests).toHaveLength(1)
      nextResponse = { status: 200, body: profile({ textures: { SKIN: { url: SKIN } } }) }
      now += NEGATIVE_TTL_MS - 1
      expect(await resolveSkinUrl(id)).toBeNull()
      expect(requests).toHaveLength(1)
      now += 2
      expect(await resolveSkinUrl(id)).toBe(SKIN)
      expect(requests).toHaveLength(2)
    } finally { spy.mockRestore() }
  })
  it('caches a 404 permanently', async () => {
    const id = uuid()
    nextResponse = { status: 404, body: '' }
    await resolveSkinUrl(id)
    await resolveSkinUrl(id)
    expect(requests).toHaveLength(1)
  })
  it('returns null for a blank/invalid uuid without a network call', async () => {
    expect(await resolveSkinUrl('')).toBeNull()
    expect(await resolveSkinUrl('not-a-uuid')).toBeNull()
    expect(requests).toHaveLength(0)
  })
})
