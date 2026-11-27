import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { type CaptureConfig, DEFAULT_CAPTURE_CONFIG, isCaptureCommandMode } from '../../shared/capture'

// The Mod Injector capture policy is a per-owner VIEW filter, not a capture
// limit: the injected mod always captures everything (so the server DB is
// complete), and this preference only governs which command events the app
// shows. Stored separately from the Reverse Proxy capture config so the two
// tabs' preferences never clobber each other.
const configFile = (): string => join(app.getPath('userData'), 'modinject-view-policy.json')

function defaults(): CaptureConfig {
  return { ...DEFAULT_CAPTURE_CONFIG }
}

function normalizeCommands(list: unknown): string[] {
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    const t = item.trim()
    if (t === '' || seen.has(t)) continue
    seen.add(t)
    out.push(t)
  }
  return out
}

export async function saveModinjectViewPolicy(cfg: CaptureConfig): Promise<void> {
  const mode = isCaptureCommandMode(cfg.captureCommands) ? cfg.captureCommands : 'all'
  const stored: CaptureConfig = { captureCommands: mode, selectedCommands: normalizeCommands(cfg.selectedCommands) }
  writeFileSync(configFile(), JSON.stringify(stored), 'utf8')
}

export async function loadModinjectViewPolicy(): Promise<CaptureConfig> {
  if (!existsSync(configFile())) return defaults()
  try {
    const parsed = JSON.parse(readFileSync(configFile()).toString('utf8')) as unknown
    if (typeof parsed !== 'object' || parsed === null) return defaults()
    const obj = parsed as Record<string, unknown>
    if (!isCaptureCommandMode(obj.captureCommands)) return defaults()
    if (!Array.isArray(obj.selectedCommands) || !obj.selectedCommands.every((x) => typeof x === 'string')) {
      return defaults()
    }
    return { captureCommands: obj.captureCommands, selectedCommands: obj.selectedCommands as string[] }
  } catch {
    return defaults()
  }
}
