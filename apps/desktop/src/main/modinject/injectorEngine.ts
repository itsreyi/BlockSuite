import { readZip, writeZip, textOf, bytesOf } from './zip'
import { InjectError, type FabricModInfo, type InjectBakeConfig } from './types'

const FABRIC_MOD = 'fabric.mod.json'

export function readFabricMod(jarBytes: Uint8Array): FabricModInfo {
  const entries = readZip(jarBytes) // throws NotFabric on non-zip
  const raw = entries[FABRIC_MOD]
  if (!raw) throw new InjectError('NotFabric', 'no fabric.mod.json in jar')
  let json: { id?: string; name?: string; depends?: { minecraft?: string | string[] } }
  try {
    json = JSON.parse(textOf(raw))
  } catch {
    throw new InjectError('NotFabric', 'fabric.mod.json is not valid JSON')
  }
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    throw new InjectError('NotFabric', 'fabric.mod.json is not a JSON object')
  }
  const dep = json.depends && typeof json.depends === 'object' ? json.depends.minecraft : undefined
  const minecraftDepends = dep === undefined ? [] : Array.isArray(dep) ? dep : [dep]
  // `icon` may be a string path or (Fabric allows) a size→path map; take the string form only.
  const icon = typeof (json as { icon?: unknown }).icon === 'string' ? (json as { icon: string }).icon : null
  return {
    id: json.id ?? '',
    name: json.name ?? json.id ?? '',
    minecraftDepends,
    icon
  }
}

// Reads the carrier's declared icon resource and returns it as a data URI, or
// null when there is no icon / it is missing / unreadable. Best-effort: a bad
// icon must never fail an inject.
export function readModIconDataUri(jarBytes: Uint8Array, iconPath: string | null): string | null {
  if (!iconPath) return null
  try {
    const entries = readZip(jarBytes)
    const bytes = entries[iconPath.replace(/^\/+/, '')]
    if (!bytes || bytes.length === 0) return null
    const ext = iconPath.toLowerCase().slice(iconPath.lastIndexOf('.') + 1)
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/png'
    return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
  } catch {
    return null
  }
}

function parseVer(v: string): number[] {
  return v.split('.').map((p) => parseInt(p, 10) || 0)
}

function cmpVer(a: string, b: string): number {
  const pa = parseVer(a)
  const pb = parseVer(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d < 0 ? -1 : 1
  }
  return 0
}

function isWildcardSegment(seg: string): boolean {
  return seg === 'x' || seg === '*'
}

function satisfiesClause(version: string, clause: string): boolean {
  const c = clause.trim()
  if (c === '*') return true
  if (c.startsWith('>=')) return cmpVer(version, c.slice(2).trim()) >= 0
  if (c.startsWith('<=')) return cmpVer(version, c.slice(2).trim()) <= 0
  if (c.startsWith('>')) return cmpVer(version, c.slice(1).trim()) > 0
  if (c.startsWith('<')) return cmpVer(version, c.slice(1).trim()) < 0
  if (c.startsWith('~')) {
    const base = parseVer(c.slice(1).trim())
    const v = parseVer(version)
    return v[0] === base[0] && (base[1] === undefined || v[1] === base[1])
  }
  const segs = c.split('.')
  if (segs.length > 1 && isWildcardSegment(segs[segs.length - 1])) {
    const prefix = segs.slice(0, -1).join('.')
    return version === prefix || version.startsWith(prefix + '.')
  }
  return cmpVer(version, c) === 0
}

// A constraint is whitespace-separated AND clauses (e.g. ">=1.21.11 <1.22").
function satisfies(version: string, constraint: string): boolean {
  const clauses = constraint.trim().split(/\s+/).filter(Boolean)
  return clauses.length > 0 && clauses.every((cl) => satisfiesClause(version, cl))
}

export function resolvePayloadVersion(minecraftDepends: string[], availableVersions: string[]): string {
  const matches = availableVersions.filter((v) => minecraftDepends.some((c) => satisfies(v, c)))
  if (matches.length === 0) throw new InjectError('NoPayloadForVersion', 'no published payload matches the carrier MC version')
  return matches.sort(cmpVer)[matches.length - 1]
}

function isBlank(s: string): boolean {
  return s === undefined || s === null || s.trim() === ''
}

function isWsEndpoint(endpoint: string): boolean {
  try {
    const scheme = new URL(endpoint).protocol.replace(/:$/, '').toLowerCase()
    return scheme === 'ws' || scheme === 'wss'
  } catch {
    return false
  }
}

function validateBakeConfig(c: InjectBakeConfig): void {
  if (isBlank(c.endpoint) || isBlank(c.ownerToken) || isBlank(c.wildcard)) {
    throw new InjectError('BadConfig', 'endpoint, ownerToken and wildcard are required')
  }
  if (!isWsEndpoint(c.endpoint)) {
    throw new InjectError('BadConfig', 'endpoint must be a ws:// or wss:// URL')
  }
}

export function bakeConfig(payloadBytes: Uint8Array, config: InjectBakeConfig): Uint8Array {
  validateBakeConfig(config)
  const entries = readZip(payloadBytes)
  entries['modinject-config.json'] = bytesOf(JSON.stringify(config))
  return writeZip(entries)
}

const NESTED_PREFIX = 'META-INF/jars/blocksuite-modinject-'

export function nest(carrierBytes: Uint8Array, bakedPayloadBytes: Uint8Array, payloadVersion: string): Uint8Array {
  const entries = readZip(carrierBytes)
  const rawFm = entries[FABRIC_MOD]
  if (!rawFm) throw new InjectError('NotFabric', 'carrier has no fabric.mod.json')

  // Remove any prior blocksuite-modinject nested jar(s).
  for (const key of Object.keys(entries)) {
    if (key.startsWith(NESTED_PREFIX)) delete entries[key]
  }

  const nestedName = `${NESTED_PREFIX}${payloadVersion}.jar`
  entries[nestedName] = bakedPayloadBytes

  const fm = JSON.parse(textOf(rawFm)) as { jars?: { file: string }[] }
  const keptJars = (fm.jars ?? []).filter((j) => !j.file.startsWith(NESTED_PREFIX))
  fm.jars = [...keptJars, { file: nestedName }]
  entries[FABRIC_MOD] = bytesOf(JSON.stringify(fm))

  return writeZip(entries)
}
