import { describe, it, expect, vi } from 'vitest'
import { createApiClient, ApiError } from '../../src/main/api/client'

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

describe('api client', () => {
  it('getMe attaches bearer and returns the body', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { user: { id: '1', discordId: 'd', username: 'a', avatarUrl: null }, wildcard: null }))
    const client = createApiClient('http://cp', () => 'tok', fetchImpl as unknown as typeof fetch)
    const me = await client.getMe()
    expect(me.wildcard).toBeNull()
    const [, init] = fetchImpl.mock.calls[0]
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
  })
  it('claimWildcard maps a 409 error body to ApiError', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(409, { error: { code: 'label_taken', message: 'x' } }))
    const client = createApiClient('http://cp', () => 'tok', fetchImpl as unknown as typeof fetch)
    await expect(client.claimWildcard('pati')).rejects.toMatchObject({ status: 409, code: 'label_taken' })
  })
  it('getTunnelToken maps snake_case to camelCase', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { tunnel_token: 'jwt', expires_at: '2026-01-01T00:00:00Z' }))
    const client = createApiClient('http://cp', () => 'tok', fetchImpl as unknown as typeof fetch)
    const t = await client.getTunnelToken()
    expect(t.tunnelToken).toBe('jwt')
    expect(t.expiresAt).toBe('2026-01-01T00:00:00Z')
  })
  it('throws ApiError(401) when there is no token', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(401, { error: { code: 'unauthorized', message: 'x' } }))
    const client = createApiClient('http://cp', () => null, fetchImpl as unknown as typeof fetch)
    await expect(client.getMe()).rejects.toBeInstanceOf(ApiError)
  })
  it('getArtifactManifest returns the parsed manifest', async () => {
    const manifest = { artifacts: [{ id: 'velocity', version: '1.0', sha256: 'abc', size: 3, url: '/artifacts/velocity/1.0' }] }
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(manifest), { status: 200 }))
    const api = createApiClient('http://cp', () => 'tok', fetchImpl as unknown as typeof fetch)
    expect(await api.getArtifactManifest()).toEqual(manifest)
    expect(fetchImpl).toHaveBeenCalledWith('http://cp/artifacts/manifest', expect.objectContaining({ method: 'GET' }))
  })

  it('downloadArtifact returns the bytes and sends the bearer token', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4])
    const fetchImpl = vi.fn(async () => new Response(bytes, { status: 200 }))
    const api = createApiClient('http://cp', () => 'tok', fetchImpl as unknown as typeof fetch)
    const out = await api.downloadArtifact('/artifacts/velocity/1.0')
    expect(Array.from(out)).toEqual([1, 2, 3, 4])
    expect(fetchImpl).toHaveBeenCalledWith('http://cp/artifacts/velocity/1.0',
      expect.objectContaining({ headers: expect.objectContaining({ authorization: 'Bearer tok' }) }))
  })

  it('downloadArtifact throws ApiError on a non-ok response', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 404 }))
    const api = createApiClient('http://cp', () => 'tok', fetchImpl as unknown as typeof fetch)
    await expect(api.downloadArtifact('/artifacts/velocity/9.9')).rejects.toMatchObject({ status: 404 })
  })

  it('getIngestToken posts and maps the snake_case response', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ingest_token: 'itok', expires_at: '2026-09-17T00:00:00Z' }), { status: 200 }))
    const api = createApiClient('http://cp', () => 'sess', fetchImpl as unknown as typeof fetch)
    expect(await api.getIngestToken()).toEqual({ ingestToken: 'itok', expiresAt: '2026-09-17T00:00:00Z' })
    expect(fetchImpl).toHaveBeenCalledWith('http://cp/ingest/token', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ authorization: 'Bearer sess' })
    }))
  })

  it('getIngestToken throws an ApiError on a non-ok response', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'no_wildcard', message: 'x' } }), { status: 400 }))
    const api = createApiClient('http://cp', () => 'sess', fetchImpl as unknown as typeof fetch)
    await expect(api.getIngestToken()).rejects.toMatchObject({ status: 400, code: 'no_wildcard' })
  })

  it('mintModinjectToken POSTs /modinject/token and returns the mint response', async () => {
    const fetchImpl = vi.fn(async (url: string, init: { method: string; body?: string }) => {
      expect(url).toBe('https://cp.test/modinject/token')
      expect(init.method).toBe('POST')
      expect(JSON.parse(init.body!)).toEqual({ label: 'my jar' })
      return new Response(JSON.stringify({ id: 't1', token: 'mi_plain', wildcard: 'reyi', label: 'my jar', createdAt: '2026-10-13T00:00:00Z' }), { status: 200 })
    }) as unknown as typeof fetch
    const api = createApiClient('https://cp.test', () => 'session-token', fetchImpl)
    const r = await api.mintModinjectToken('my jar')
    expect(r.token).toBe('mi_plain')
    expect(r.wildcard).toBe('reyi')
    expect(r.id).toBe('t1')
  })

  it('listModinjectTokens GETs /modinject/tokens', async () => {
    const rows = [{ id: 't1', wildcard: 'reyi', label: null, createdAt: 'z', revokedAt: null }]
    const fetchImpl = vi.fn(async (url: string, init: { method: string }) => {
      expect(url).toBe('https://cp.test/modinject/tokens')
      expect(init.method).toBe('GET')
      return new Response(JSON.stringify(rows), { status: 200 })
    }) as unknown as typeof fetch
    const api = createApiClient('https://cp.test', () => 's', fetchImpl)
    expect(await api.listModinjectTokens()).toEqual(rows)
  })

  it('getModinjectPresence GETs /modinject/presence and unwraps players', async () => {
    const players = [{ playerUuid: 'u1', username: 'Ada', playerIp: '1.2.3.4', skin: null }]
    const fetchImpl = vi.fn(async (url: string, init: { method: string }) => {
      expect(url).toBe('https://cp.test/modinject/presence')
      expect(init.method).toBe('GET')
      return new Response(JSON.stringify({ players }), { status: 200 })
    }) as unknown as typeof fetch
    const api = createApiClient('https://cp.test', () => 's', fetchImpl)
    expect(await api.getModinjectPresence()).toEqual(players)
  })

  it('getModinjectClient GETs /modinject/client/:uuid (encoded) and returns the snapshot or null', async () => {
    const snap = { worlds: [], servers: [], updatedAt: '2026-10-17T00:00:00Z' }
    const fetchImpl = vi.fn(async (url: string, init: { method: string }) => {
      expect(url).toBe('https://cp.test/modinject/client/a%2Fb')
      expect(init.method).toBe('GET')
      return new Response(JSON.stringify(snap), { status: 200 })
    }) as unknown as typeof fetch
    const api = createApiClient('https://cp.test', () => 's', fetchImpl)
    expect(await api.getModinjectClient('a/b')).toEqual(snap)
    const nullFetch = vi.fn(async () => new Response('null', { status: 200 })) as unknown as typeof fetch
    expect(await createApiClient('https://cp.test', () => 's', nullFetch).getModinjectClient('u1')).toBeNull()
  })

  it('clearModinject POSTs /modinject/clear with the playerUuid (or null)', async () => {
    const bodies: unknown[] = []
    const fetchImpl = vi.fn(async (url: string, init: { method: string; body?: string }) => {
      expect(url).toBe('https://cp.test/modinject/clear')
      expect(init.method).toBe('POST')
      bodies.push(JSON.parse(init.body as string))
      return new Response(JSON.stringify({ clearedAt: 'z' }), { status: 200 })
    }) as unknown as typeof fetch
    const api = createApiClient('https://cp.test', () => 's', fetchImpl)
    await expect(api.clearModinject(null)).resolves.toBeUndefined()
    await api.clearModinject('u1')
    expect(bodies).toEqual([{ playerUuid: null }, { playerUuid: 'u1' }])
  })

  it('revokeModinjectToken POSTs the encoded revoke URL without a body', async () => {
    const fetchImpl = vi.fn(async (url: string, init: { method: string; body?: string }) => {
      expect(url).toBe('https://cp.test/modinject/tokens/a%2Fb/revoke')
      expect(init.method).toBe('POST')
      expect(init.body).toBeUndefined()
      return new Response(null, { status: 204 })
    }) as unknown as typeof fetch
    const api = createApiClient('https://cp.test', () => 's', fetchImpl)
    await expect(api.revokeModinjectToken('a/b')).resolves.toBeUndefined()
  })
})
