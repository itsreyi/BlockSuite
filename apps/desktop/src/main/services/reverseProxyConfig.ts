import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync, rmSync } from 'fs'
import { join } from 'path'
import type { ReverseProxyConfig } from '../../shared/reverseProxy'

const configFile = (): string => join(app.getPath('userData'), 'reverse-proxy.json')
const secretFile = (): string => join(app.getPath('userData'), 'reverse-proxy-secret.bin')

interface StoredConfig {
  destinationHost: string
  destinationPort: number
  forwardingMode: ReverseProxyConfig['forwardingMode']
  onlineMode?: boolean
  motd?: string
  maxPlayers?: number
  viaEnabled?: boolean
  iconDataUri?: string
  onlinePlayers?: number
  kickMessage?: string
  whitelistEnabled?: boolean
  whitelist?: string[]
  whitelistMessage?: string
}

function writeSecret(secret: string | null): void {
  if (secret === null) { if (existsSync(secretFile())) rmSync(secretFile()); return }
  const buf = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(secret)
    : Buffer.from(secret, 'utf8')
  writeFileSync(secretFile(), buf)
}

function readSecret(): string | null {
  if (!existsSync(secretFile())) return null
  const buf = readFileSync(secretFile())
  return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8')
}

export async function saveReverseProxyConfig(cfg: ReverseProxyConfig): Promise<void> {
  const stored: StoredConfig = {
    destinationHost: cfg.destinationHost,
    destinationPort: cfg.destinationPort,
    forwardingMode: cfg.forwardingMode
  }
  if (typeof cfg.onlineMode === 'boolean') stored.onlineMode = cfg.onlineMode
  if (typeof cfg.motd === 'string' && cfg.motd.trim() !== '') stored.motd = cfg.motd
  if (typeof cfg.maxPlayers === 'number' && Number.isInteger(cfg.maxPlayers) && cfg.maxPlayers >= 1) {
    stored.maxPlayers = cfg.maxPlayers
  }
  if (typeof cfg.viaEnabled === 'boolean') stored.viaEnabled = cfg.viaEnabled
  if (typeof cfg.iconDataUri === 'string' && cfg.iconDataUri.startsWith('data:image/')) {
    stored.iconDataUri = cfg.iconDataUri
  }
  if (typeof cfg.onlinePlayers === 'number' && Number.isInteger(cfg.onlinePlayers) && cfg.onlinePlayers >= 0) {
    stored.onlinePlayers = cfg.onlinePlayers
  }
  if (typeof cfg.kickMessage === 'string' && cfg.kickMessage.trim() !== '') stored.kickMessage = cfg.kickMessage.trim()
  if (typeof cfg.whitelistEnabled === 'boolean') stored.whitelistEnabled = cfg.whitelistEnabled
  if (Array.isArray(cfg.whitelist) && cfg.whitelist.length > 0) {
    // Dedupe (case-insensitive) and drop blanks so the stored list is clean.
    const seen = new Set<string>()
    stored.whitelist = cfg.whitelist
      .map((u) => u.trim())
      .filter((u) => u !== '' && !seen.has(u.toLowerCase()) && (seen.add(u.toLowerCase()), true))
  }
  if (typeof cfg.whitelistMessage === 'string' && cfg.whitelistMessage.trim() !== '') {
    stored.whitelistMessage = cfg.whitelistMessage.trim()
  }
  writeFileSync(configFile(), JSON.stringify(stored), 'utf8')
  writeSecret(cfg.forwardingSecret)
}

export async function loadReverseProxyConfig(): Promise<ReverseProxyConfig | null> {
  if (!existsSync(configFile())) return null
  try {
    const stored = JSON.parse(readFileSync(configFile()).toString('utf8')) as StoredConfig
    return { ...stored, forwardingSecret: readSecret() }
  } catch {
    return null
  }
}
