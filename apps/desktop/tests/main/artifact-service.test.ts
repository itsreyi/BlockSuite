import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { createArtifactService } from '../../src/main/services/artifactService'

let root: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'artcache-')) })
afterEach(() => { rmSync(root, { recursive: true, force: true }) })

const bytes = new Uint8Array([10, 20, 30, 40])
const sha = createHash('sha256').update(bytes).digest('hex')
function manifest(version = '1.0', digest = sha) {
  return { artifacts: [{ id: 'velocity', version, sha256: digest, size: bytes.length, url: `/artifacts/velocity/${version}` }] }
}

describe('artifactService', () => {
  it('downloads, verifies and promotes on a cache miss, then pathFor resolves', async () => {
    const api = { getArtifactManifest: vi.fn(async () => manifest()), downloadArtifact: vi.fn(async () => bytes) }
    const svc = createArtifactService({ api, cacheRoot: root })
    await svc.ensureArtifacts(['velocity'])
    expect(api.downloadArtifact).toHaveBeenCalledWith('/artifacts/velocity/1.0')
    const p = svc.pathFor('velocity')
    expect(p && existsSync(p)).toBe(true)
  })

  it('does not re-download when the cached file already matches', async () => {
    const api = { getArtifactManifest: vi.fn(async () => manifest()), downloadArtifact: vi.fn(async () => bytes) }
    await createArtifactService({ api, cacheRoot: root }).ensureArtifacts(['velocity'])
    const api2 = { getArtifactManifest: vi.fn(async () => manifest()), downloadArtifact: vi.fn(async () => bytes) }
    const svc2 = createArtifactService({ api: api2, cacheRoot: root })
    await svc2.ensureArtifacts(['velocity'])
    expect(api2.downloadArtifact).not.toHaveBeenCalled()
    expect(svc2.pathFor('velocity')).not.toBeNull()
  })

  it('rejects and keeps the cache untouched on a sha256 mismatch', async () => {
    const api = { getArtifactManifest: vi.fn(async () => manifest('1.0', 'deadbeef')), downloadArtifact: vi.fn(async () => bytes) }
    const svc = createArtifactService({ api, cacheRoot: root })
    await expect(svc.ensureArtifacts(['velocity'])).rejects.toThrow(/sha256|checksum|verif/i)
    expect(svc.pathFor('velocity')).toBeNull()
  })

  it('prunes older versions after promoting a new one', async () => {
    const api1 = { getArtifactManifest: vi.fn(async () => manifest('1.0')), downloadArtifact: vi.fn(async () => bytes) }
    await createArtifactService({ api: api1, cacheRoot: root }).ensureArtifacts(['velocity'])
    const b2 = new Uint8Array([9, 9, 9])
    const sha2 = createHash('sha256').update(b2).digest('hex')
    const api2 = { getArtifactManifest: vi.fn(async () => ({ artifacts: [{ id: 'velocity', version: '2.0', sha256: sha2, size: 3, url: '/artifacts/velocity/2.0' }] })), downloadArtifact: vi.fn(async () => b2) }
    const svc2 = createArtifactService({ api: api2, cacheRoot: root })
    await svc2.ensureArtifacts(['velocity'])
    expect(readdirSync(join(root, 'velocity'))).toEqual(['2.0'])
  })

  it('rejects when a required id is absent from the manifest', async () => {
    const api = { getArtifactManifest: vi.fn(async () => ({ artifacts: [] })), downloadArtifact: vi.fn(async () => bytes) }
    const svc = createArtifactService({ api, cacheRoot: root })
    await expect(svc.ensureArtifacts(['velocity'])).rejects.toThrow(/velocity/)
  })

  it('pins a requested version and reuses a supplied manifest without refetching', async () => {
    const m = { artifacts: [
      { id: 'velocity', version: '1.0', sha256: 'deadbeef', size: 1, url: '/artifacts/velocity/1.0' },
      { id: 'velocity', version: '2.0', sha256: sha, size: bytes.length, url: '/artifacts/velocity/2.0' }
    ] }
    const api = { getArtifactManifest: vi.fn(async () => m), downloadArtifact: vi.fn(async () => bytes) }
    const svc = createArtifactService({ api, cacheRoot: root })
    await svc.ensureArtifacts(['velocity'], { versions: { velocity: '2.0' }, manifest: m })
    expect(api.getArtifactManifest).not.toHaveBeenCalled()
    expect(api.downloadArtifact).toHaveBeenCalledWith('/artifacts/velocity/2.0')
    await expect(svc.ensureArtifacts(['velocity'], { versions: { velocity: '9.9' }, manifest: m })).rejects.toThrow(/9\.9/)
  })
})
