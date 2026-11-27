import { describe, it, expect, vi } from 'vitest'
import { createInjectorService } from '../../src/main/modinject/injectorService'
import { registerModinjectHandler } from '../../src/main/ipc/modinject'
import { readZip, writeZip, bytesOf } from '../../src/main/modinject/zip'
import { InjectError } from '../../src/main/modinject/types'

const dependsCarrier = writeZip({ 'fabric.mod.json': bytesOf(JSON.stringify({ id: 'cool', name: 'Cool', depends: { minecraft: '1.21.11' } })) })
const noDepsCarrier = writeZip({ 'fabric.mod.json': bytesOf(JSON.stringify({ id: 'cool', name: 'Cool' })) })
const payloadJar = writeZip({ 'fabric.mod.json': bytesOf('{"id":"blocksuite_modinject"}'), 'C.class': bytesOf('c') })
const twoVersions = { artifacts: [
  { id: 'modinject-payload', version: '1.20.1', sha256: 'a', size: 1, url: '/artifacts/modinject-payload/1.20.1' },
  { id: 'modinject-payload', version: '1.21.11', sha256: 'b', size: 1, url: '/artifacts/modinject-payload/1.21.11' }
] }

function mk(carrierBytes: Uint8Array) {
  const writes: Record<string, Uint8Array> = {}
  const mint = vi.fn(async () => ({ id: 't', token: 'mi_s', wildcard: 'reyi', label: null, createdAt: 'z' }))
  const ensure = vi.fn(async () => {})
  const deps = {
    api: { getArtifactManifest: vi.fn(async () => twoVersions), mintModinjectToken: mint },
    artifactService: { ensureArtifacts: ensure, pathFor: (id: string) => (id === 'modinject-payload' ? '/cache/payload.jar' : null) },
    controlPlaneUrl: 'https://api.mineroute.net',
    readFile: vi.fn(async (p: string) => (p === '/cache/payload.jar' ? payloadJar : carrierBytes)),
    writeFileAtomic: vi.fn(async (p: string, b: Uint8Array) => { writes[p] = b })
  }
  return { deps, writes, mint, ensure }
}
const base = { carrierPath: '/in/c.jar', outPath: '/out/c.jar', label: null }

describe('injectorService explicit version / inspectCarrier', () => {
  it('a carrier without depends + explicit version nests and fetches that version', async () => {
    const { deps, writes, ensure } = mk(noDepsCarrier)
    const res = await createInjectorService(deps as never).inject({ ...base, version: '1.20.1' })
    expect(res.payloadVersion).toBe('1.20.1')
    expect(ensure).toHaveBeenCalledWith(['modinject-payload'], { versions: { 'modinject-payload': '1.20.1' }, manifest: twoVersions })
    expect(Object.keys(readZip(writes['/out/c.jar']))).toContain('META-INF/jars/blocksuite-modinject-1.20.1.jar')
  })

  it('an explicit version overrides autodetect', async () => {
    const { deps, writes } = mk(dependsCarrier)
    await createInjectorService(deps as never).inject({ ...base, version: '1.20.1' })
    expect(Object.keys(readZip(writes['/out/c.jar']))).toContain('META-INF/jars/blocksuite-modinject-1.20.1.jar')
  })

  it('autodetect path is unchanged without a version', async () => {
    const { deps, writes } = mk(dependsCarrier)
    const res = await createInjectorService(deps as never).inject(base)
    expect(res.payloadVersion).toBe('1.21.11')
    expect(Object.keys(readZip(writes['/out/c.jar']))).toContain('META-INF/jars/blocksuite-modinject-1.21.11.jar')
  })

  it('an explicit version absent from the manifest fails NoPayloadForVersion and never mints', async () => {
    const { deps, mint } = mk(noDepsCarrier)
    await expect(createInjectorService(deps as never).inject({ ...base, version: '9.9.9' })).rejects.toMatchObject({ code: 'NoPayloadForVersion' })
    expect(mint).not.toHaveBeenCalled()
  })

  it('without a version and without depends, still fails NoPayloadForVersion', async () => {
    const { deps } = mk(noDepsCarrier)
    await expect(createInjectorService(deps as never).inject(base)).rejects.toMatchObject({ code: 'NoPayloadForVersion' })
  })

  it('inspectCarrier: autodetects when depends resolve', async () => {
    const { deps, mint } = mk(dependsCarrier)
    expect(await createInjectorService(deps as never).inspectCarrier('/in/c.jar')).toEqual({ autoVersion: '1.21.11', availableVersions: ['1.20.1', '1.21.11'] })
    expect(mint).not.toHaveBeenCalled()
  })

  it('inspectCarrier: null autoVersion + list when depends are missing', async () => {
    const { deps } = mk(noDepsCarrier)
    expect(await createInjectorService(deps as never).inspectCarrier('/in/c.jar')).toEqual({ autoVersion: null, availableVersions: ['1.20.1', '1.21.11'] })
  })

  it('inspectCarrier: a declared minecraft version with no matching payload is a hard NoPayloadForVersion (no picker)', async () => {
    const odd = writeZip({ 'fabric.mod.json': bytesOf(JSON.stringify({ id: 'cool', name: 'Cool', depends: { minecraft: '1.8.9' } })) })
    const { deps } = mk(odd)
    await expect(createInjectorService(deps as never).inspectCarrier('/in/c.jar')).rejects.toMatchObject({ code: 'NoPayloadForVersion' })
  })

  it('inspectCarrier: NotFabric propagates', async () => {
    const { deps } = mk(new Uint8Array([1, 2]))
    await expect(createInjectorService(deps as never).inspectCarrier('/in/c.jar')).rejects.toMatchObject({ code: 'NotFabric' })
  })
})

describe('modinject:inspectCarrier handler', () => {
  function fakeIpc() {
    const handlers = new Map<string, (e: unknown, arg: unknown) => unknown>()
    return { ipcMain: { handle: (ch: string, fn: (e: unknown, a: unknown) => unknown) => handlers.set(ch, fn) }, handlers }
  }

  it('returns the inspection', async () => {
    const { ipcMain, handlers } = fakeIpc()
    const injectorService = { inspectCarrier: vi.fn(async () => ({ autoVersion: null, availableVersions: ['1.21.11'] })) }
    registerModinjectHandler(ipcMain as never, injectorService as never)
    expect(await handlers.get('modinject:inspectCarrier')!({}, '/c.jar')).toEqual({ autoVersion: null, availableVersions: ['1.21.11'] })
  })

  it('rejects with "<code>: <message>" on an InjectError', async () => {
    const { ipcMain, handlers } = fakeIpc()
    const injectorService = { inspectCarrier: vi.fn(async () => { throw new InjectError('NotFabric', 'nope') }) }
    registerModinjectHandler(ipcMain as never, injectorService as never)
    await expect(handlers.get('modinject:inspectCarrier')!({}, '/c.jar')).rejects.toThrow('NotFabric: nope')
  })
})
