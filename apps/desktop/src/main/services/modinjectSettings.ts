import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { type ModinjectSettings, DEFAULT_MODINJECT_SETTINGS, normalizeMessages } from '../../shared/modinjectSettings'

const file = (): string => join(app.getPath('userData'), 'modinject-settings.json')

export async function loadModinjectSettings(): Promise<ModinjectSettings> {
  try {
    const path = file()
    if (!existsSync(path)) return { ...DEFAULT_MODINJECT_SETTINGS }
    const parsed = JSON.parse(readFileSync(path).toString('utf8')) as unknown
    if (typeof parsed !== 'object' || parsed === null) return { ...DEFAULT_MODINJECT_SETTINGS }
    const o = parsed as Record<string, unknown>
    return {
      requireConsent: typeof o.requireConsent === 'boolean' ? o.requireConsent : true,
      consentDisclaimerAck: typeof o.consentDisclaimerAck === 'boolean' ? o.consentDisclaimerAck : false,
      messages: normalizeMessages(o.messages)
    }
  } catch {
    return { ...DEFAULT_MODINJECT_SETTINGS, messages: { ...DEFAULT_MODINJECT_SETTINGS.messages } }
  }
}

export async function saveModinjectSettings(s: ModinjectSettings): Promise<void> {
  try {
    const stored: ModinjectSettings = {
      requireConsent: s.requireConsent !== false,
      consentDisclaimerAck: s.consentDisclaimerAck === true,
      messages: normalizeMessages(s.messages)
    }
    writeFileSync(file(), JSON.stringify(stored), 'utf8')
  } catch { /* best effort */ }
}
