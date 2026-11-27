import type { ArtifactManifest, ModinjectTokenResponse } from '@blocksuite2/contracts'
import { readFabricMod, resolvePayloadVersion, bakeConfig, nest, readModIconDataUri } from './injectorEngine'
import { InjectError, type InjectBakeConfig, type InjectResult } from './types'

interface Deps {
  api: {
    getArtifactManifest(): Promise<ArtifactManifest>
    mintModinjectToken(label?: string | null): Promise<ModinjectTokenResponse>
  }
  artifactService: {
    ensureArtifacts(ids: string[], opts?: { versions?: Record<string, string>; manifest?: ArtifactManifest }): Promise<void>
    pathFor(id: string): string | null
  }
  controlPlaneUrl: string
  readFile(path: string): Promise<Uint8Array>
  writeFileAtomic(path: string, bytes: Uint8Array): Promise<void>
}

export interface InjectOptions {
  carrierPath: string
  outPath: string
  label: string | null
  /** Explicit payload version (owner pick). Must exist in the manifest. */
  version?: string
  /** Bake the in-game consent screen. Defaults to true (safe) when omitted. */
  requireConsent?: boolean
}

export interface CarrierInspection {
  /** Payload version autodetected from depends.minecraft, or null if the owner must pick. */
  autoVersion: string | null
  availableVersions: string[]
}

// The baked `endpoint` is the WS BASE only (scheme + host). The MI1 payload mod
// appends `/modinject/stream` itself (see its ModInjectClient), so baking the
// full path here would make the mod connect to `.../modinject/stream/modinject/stream`
// and never reach the server. Contract: MI1 BakedConfig expects `endpoint` = base.
function wsBaseEndpoint(controlPlaneUrl: string): string {
  const u = new URL(controlPlaneUrl)
  const scheme = u.protocol === 'https:' ? 'wss' : 'ws'
  return `${scheme}://${u.host}`
}

export function createInjectorService(deps: Deps) {
  async function readCarrier(carrierPath: string): Promise<{ bytes: Uint8Array; info: ReturnType<typeof readFabricMod> }> {
    let bytes: Uint8Array
    try {
      bytes = await deps.readFile(carrierPath)
    } catch {
      throw new InjectError('NotFabric', 'could not read the carrier jar')
    }
    return { bytes, info: readFabricMod(bytes) } // throws NotFabric
  }

  async function loadManifest(): Promise<{ manifest: ArtifactManifest; versions: string[] }> {
    let manifest: ArtifactManifest
    try {
      manifest = await deps.api.getArtifactManifest()
    } catch {
      throw new InjectError('ManifestUnavailable', 'could not fetch the artifact manifest')
    }
    const versions = manifest.artifacts.filter((a) => a.id === 'modinject-payload').map((a) => a.version)
    if (versions.length === 0) throw new InjectError('ManifestUnavailable', 'no modinject-payload artifact is published')
    return { manifest, versions }
  }

  return {
    // Read-only: tells the renderer whether the carrier autodetects or needs a manual pick.
    async inspectCarrier(carrierPath: string): Promise<CarrierInspection> {
      const { info } = await readCarrier(carrierPath)
      const { versions } = await loadManifest()
      // Picker only when the carrier OMITS depends.minecraft. A declared-but-unsupported
      // version stays a hard NoPayloadForVersion (resolvePayloadVersion throws it).
      const autoVersion = info.minecraftDepends.length === 0 ? null : resolvePayloadVersion(info.minecraftDepends, versions)
      return { autoVersion, availableVersions: [...versions] }
    },

    async inject({ carrierPath, outPath, label, version, requireConsent }: InjectOptions): Promise<InjectResult> {
      const { bytes: carrierBytes, info } = await readCarrier(carrierPath)
      const { manifest, versions } = await loadManifest()
      let payloadVersion: string
      if (version !== undefined) {
        if (!versions.includes(version)) throw new InjectError('NoPayloadForVersion', 'the chosen payload version is not published')
        payloadVersion = version
      } else {
        payloadVersion = resolvePayloadVersion(info.minecraftDepends, versions) // throws NoPayloadForVersion
      }

      let payloadBytes: Uint8Array
      try {
        await deps.artifactService.ensureArtifacts(['modinject-payload'], { versions: { 'modinject-payload': payloadVersion }, manifest })
        const p = deps.artifactService.pathFor('modinject-payload')
        if (!p) throw new Error('payload not cached')
        payloadBytes = await deps.readFile(p)
      } catch {
        throw new InjectError('ArtifactFetchFailed', 'could not fetch the payload artifact')
      }

      // Mint LATE: everything fallible above has succeeded.
      let mint: ModinjectTokenResponse
      try {
        mint = await deps.api.mintModinjectToken(label)
      } catch {
        throw new InjectError('MintFailed', 'could not mint an owner token')
      }

      const config: InjectBakeConfig = {
        endpoint: wsBaseEndpoint(deps.controlPlaneUrl),
        ownerToken: mint.token,
        wildcard: mint.wildcard,
        capturePolicy: 'all',
        selectedCommands: [],
        requireConsent: requireConsent !== false
      }
      const baked = bakeConfig(payloadBytes, config) // throws BadConfig
      const finalJar = nest(carrierBytes, baked, payloadVersion)

      try {
        await deps.writeFileAtomic(outPath, finalJar)
      } catch {
        throw new InjectError('WriteFailed', 'could not write the injected jar')
      }

      return { outPath, tokenId: mint.id, payloadVersion, carrierName: info.name, iconDataUri: readModIconDataUri(carrierBytes, info.icon) }
    }
  }
}
