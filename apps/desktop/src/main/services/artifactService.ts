import { mkdirSync, writeFileSync, renameSync, existsSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join, basename } from 'node:path'
import { createHash } from 'node:crypto'
import type { ArtifactManifest } from '@blocksuite2/contracts'

interface Api {
  getArtifactManifest(): Promise<ArtifactManifest>
  downloadArtifact(path: string): Promise<Uint8Array>
}

function sha256(buf: Uint8Array): string { return createHash('sha256').update(buf).digest('hex') }

export function createArtifactService(deps: { api: Api; cacheRoot: string }) {
  const resolved = new Map<string, string>() // id -> cached file path

  return {
    // `opts.versions` pins an id to an exact manifest version (default: first match);
    // `opts.manifest` reuses an already-fetched manifest instead of fetching again.
    async ensureArtifacts(ids: string[], opts?: { versions?: Record<string, string>; manifest?: ArtifactManifest }): Promise<void> {
      const manifest = opts?.manifest ?? (await deps.api.getArtifactManifest())
      for (const id of ids) {
        const pin = opts?.versions?.[id]
        const entry = manifest.artifacts.find((a) => a.id === id && (pin === undefined || a.version === pin))
        if (!entry) throw new Error(`required artifact not available: ${id}${pin ? `@${pin}` : ''}`)
        const idDir = join(deps.cacheRoot, id)
        const verDir = join(idDir, entry.version)
        const file = join(verDir, basename(entry.url))

        if (existsSync(file) && sha256(readFileSync(file)) === entry.sha256) {
          resolved.set(id, file)
          continue
        }

        const bytes = await deps.api.downloadArtifact(entry.url)
        if (sha256(bytes) !== entry.sha256) {
          throw new Error(`sha256 mismatch for artifact ${id}@${entry.version}`)
        }
        mkdirSync(verDir, { recursive: true })
        const tmp = `${file}.tmp`
        writeFileSync(tmp, bytes)
        renameSync(tmp, file) // atomic promote: a partial file is never seen as `file`
        resolved.set(id, file)

        // Prune other versions of this id now that the current one is in place.
        for (const name of readdirSync(idDir)) {
          if (name !== entry.version) rmSync(join(idDir, name), { recursive: true, force: true })
        }
      }
    },
    pathFor(id: string): string | null { return resolved.get(id) ?? null }
  }
}
