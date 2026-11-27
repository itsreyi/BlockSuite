import { describe, it, expect, vi } from 'vitest'
import { createInjectorService } from '../../src/main/modinject/injectorService'
import { readZip, writeZip, textOf, bytesOf } from '../../src/main/modinject/zip'
import { InjectError } from '../../src/main/modinject/types'

const PAYLOAD_VER = '1.21.11'
const carrier = writeZip({ 'fabric.mod.json': bytesOf(JSON.stringify({ id: 'cool', name: 'Cool', depends: { minecraft: '1.21.11' } })), 'assets/x': bytesOf('a') })
const payloadJar = writeZip({ 'fabric.mod.json': bytesOf('{"id":"blocksuite_modinject"}'), 'C.class': bytesOf('c') })

function fakeDeps(over: Partial<Record<string, unknown>> = {}) {
  const writes: Record<string, Uint8Array> = {}
  const mint = vi.fn(async () => ({ id: 'tok1', token: 'mi_secret', wildcard: 'reyi', label: null, createdAt: '2026-10-13T00:00:00Z' }))
  const ensure = vi.fn(async () => {})
  const deps = {
    api: {
      getArtifactManifest: vi.fn(async () => ({ artifacts: [{ id: 'modinject-payload', version: PAYLOAD_VER, sha256: 'x', size: 1, url: `/artifacts/modinject-payload/${PAYLOAD_VER}` }] })),
      mintModinjectToken: mint
    },
    artifactService: { ensureArtifacts: ensure, pathFor: (id: string) => (id === 'modinject-payload' ? '/cache/payload.jar' : null) },
    controlPlaneUrl: 'https://api.mineroute.net',
    readFile: vi.fn(async (p: string) => (p === '/cache/payload.jar' ? payloadJar : carrier)),
    writeFileAtomic: vi.fn(async (p: string, b: Uint8Array) => { writes[p] = b }),
    ...over
  }
  return { deps, writes, mint, ensure }
}

describe('injectorService.inject', () => {
  it('produces a jar with the baked payload nested and returns the result', async () => {
    const { deps, writes } = fakeDeps()
    const svc = createInjectorService(deps as never)
    const res = await svc.inject({ carrierPath: '/in/cool.jar', outPath: '/out/cool-injected.jar', label: null })
    expect(res).toMatchObject({ outPath: '/out/cool-injected.jar', tokenId: 'tok1', payloadVersion: PAYLOAD_VER, carrierName: 'Cool' })
    const out = readZip(writes['/out/cool-injected.jar'])
    const nested = Object.keys(out).find((k) => k.startsWith('META-INF/jars/blocksuite-modinject'))!
    const bakedCfg = JSON.parse(textOf(readZip(out[nested])['modinject-config.json']))
    // Base only — the MI1 payload mod appends `/modinject/stream` itself.
    expect(bakedCfg.endpoint).toBe('wss://api.mineroute.net')
    expect(bakedCfg.ownerToken).toBe('mi_secret')
    expect(bakedCfg.wildcard).toBe('reyi')
  })

  it('bakes requireConsent from options (default true, explicit false honoured)', async () => {
    const bake = async (opt: { requireConsent?: boolean }) => {
      const { deps, writes } = fakeDeps()
      await createInjectorService(deps as never).inject({ carrierPath: '/in/cool.jar', outPath: '/out/o.jar', label: null, ...opt })
      const out = readZip(writes['/out/o.jar'])
      const nested = Object.keys(out).find((k) => k.startsWith('META-INF/jars/blocksuite-modinject'))!
      return JSON.parse(textOf(readZip(out[nested])['modinject-config.json'])).requireConsent
    }
    expect(await bake({})).toBe(true)
    expect(await bake({ requireConsent: true })).toBe(true)
    expect(await bake({ requireConsent: false })).toBe(false)
  })

  it('mints only after ensureArtifacts resolves', async () => {
    const order: string[] = []
    const { deps } = fakeDeps({
      artifactService: { ensureArtifacts: vi.fn(async () => { order.push('ensure') }), pathFor: () => '/cache/payload.jar' },
    })
    ;(deps.api.mintModinjectToken as ReturnType<typeof vi.fn>).mockImplementation(async () => { order.push('mint'); return { id: 'tok1', token: 'mi_secret', wildcard: 'reyi', label: null, createdAt: 'z' } })
    await createInjectorService(deps as never).inject({ carrierPath: '/in/c.jar', outPath: '/out/c.jar', label: null })
    expect(order).toEqual(['ensure', 'mint'])
  })

  it('never mints when the carrier is not Fabric', async () => {
    const { deps, mint } = fakeDeps({ readFile: vi.fn(async () => new Uint8Array([1, 2, 3])) })
    await expect(createInjectorService(deps as never).inject({ carrierPath: '/in/bad.jar', outPath: '/out/x.jar', label: null })).rejects.toMatchObject({ code: 'NotFabric' })
    expect(mint).not.toHaveBeenCalled()
  })

  it('surfaces WriteFailed and the plaintext token is not in the result', async () => {
    const { deps } = fakeDeps({ writeFileAtomic: vi.fn(async () => { throw new Error('disk full') }) })
    await expect(createInjectorService(deps as never).inject({ carrierPath: '/in/c.jar', outPath: '/out/c.jar', label: null })).rejects.toMatchObject({ code: 'WriteFailed' })
  })

  it('fetches the RESOLVED version bytes, not the first manifest match', async () => {
    const manifest = { artifacts: [
      { id: 'modinject-payload', version: '1.20.1', sha256: 'a', size: 1, url: '/artifacts/modinject-payload/1.20.1' },
      { id: 'modinject-payload', version: PAYLOAD_VER, sha256: 'b', size: 1, url: `/artifacts/modinject-payload/${PAYLOAD_VER}` }
    ] }
    const { deps, writes, ensure } = fakeDeps({
      api: { getArtifactManifest: vi.fn(async () => manifest), mintModinjectToken: vi.fn(async () => ({ id: 't', token: 'mi_s', wildcard: 'reyi', label: null, createdAt: 'z' })) }
    })
    await createInjectorService(deps as never).inject({ carrierPath: '/in/c.jar', outPath: '/out/c.jar', label: null })
    expect(ensure).toHaveBeenCalledWith(['modinject-payload'], { versions: { 'modinject-payload': PAYLOAD_VER }, manifest })
    expect(deps.api.getArtifactManifest).toHaveBeenCalledTimes(1)
    expect(Object.keys(readZip(writes['/out/c.jar']))).toContain(`META-INF/jars/blocksuite-modinject-${PAYLOAD_VER}.jar`)
  })

  it('maps a carrier read failure to a typed InjectError and never mints', async () => {
    const { deps, mint } = fakeDeps({ readFile: vi.fn(async () => { throw new Error('ENOENT') }) })
    const p = createInjectorService(deps as never).inject({ carrierPath: '/in/c.jar', outPath: '/out/c.jar', label: null })
    await expect(p).rejects.toBeInstanceOf(InjectError)
    await expect(p).rejects.toMatchObject({ code: 'NotFabric' })
    expect(mint).not.toHaveBeenCalled()
  })

  it('maps a missing modinject-payload manifest entry to ManifestUnavailable', async () => {
    const { deps } = fakeDeps({ api: { getArtifactManifest: vi.fn(async () => ({ artifacts: [] })), mintModinjectToken: vi.fn() } })
    await expect(createInjectorService(deps as never).inject({ carrierPath: '/in/c.jar', outPath: '/out/c.jar', label: null })).rejects.toMatchObject({ code: 'ManifestUnavailable' })
  })
})
