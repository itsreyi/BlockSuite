export type InjectCode =
  | 'NotFabric'
  | 'NoPayloadForVersion'
  | 'ManifestUnavailable'
  | 'ArtifactFetchFailed'
  | 'MintFailed'
  | 'BadConfig'
  | 'WriteFailed'

export class InjectError extends Error {
  constructor(public code: InjectCode, message?: string) {
    super(message ?? code)
    this.name = 'InjectError'
  }
}

export interface FabricModInfo {
  id: string
  name: string
  minecraftDepends: string[]
  /** `icon` path declared in fabric.mod.json (a resource path inside the jar), if any. */
  icon: string | null
}

export interface InjectBakeConfig {
  endpoint: string
  ownerToken: string
  wildcard: string
  capturePolicy: string
  selectedCommands: string[]
  requireConsent: boolean
}

export interface InjectResult {
  outPath: string
  tokenId: string
  payloadVersion: string
  carrierName: string
  /** The carrier mod's icon as a data URI (from its fabric.mod.json `icon`), or null. */
  iconDataUri: string | null
}
