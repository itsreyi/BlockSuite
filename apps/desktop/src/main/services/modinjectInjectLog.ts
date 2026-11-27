import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { type InjectLog, type InjectLogEntry, EMPTY_INJECT_LOG } from '../../shared/modinjectInjectLog'

const file = (): string => join(app.getPath('userData'), 'modinject-inject-log.json')

function isEntry(v: unknown): v is InjectLogEntry {
  if (typeof v !== 'object' || v === null) return false
  const e = v as Record<string, unknown>
  return typeof e.tokenId === 'string'
    && typeof e.name === 'string'
    && typeof e.version === 'string'
    && (e.label === null || typeof e.label === 'string')
    && (e.iconDataUri === null || typeof e.iconDataUri === 'string')
    && typeof e.injectedAt === 'string'
}

export function readInjectLog(): InjectLog {
  try {
    const path = file()
    if (!existsSync(path)) return { records: {}, hidden: [] }
    const parsed = JSON.parse(readFileSync(path).toString('utf8')) as unknown
    if (typeof parsed !== 'object' || parsed === null) return { records: {}, hidden: [] }
    const obj = parsed as Record<string, unknown>
    const records: Record<string, InjectLogEntry> = {}
    if (obj.records && typeof obj.records === 'object') {
      for (const [k, v] of Object.entries(obj.records as Record<string, unknown>)) {
        if (isEntry(v)) records[k] = v
      }
    }
    const hidden = Array.isArray(obj.hidden)
      ? obj.hidden.filter((x): x is string => typeof x === 'string')
      : []
    return { records, hidden }
  } catch {
    return { records: {}, hidden: [] }
  }
}

function write(log: InjectLog): void {
  try {
    writeFileSync(file(), JSON.stringify(log), 'utf8')
  } catch { /* best effort — a missing local record just means a label-only card */ }
}

// Best-effort: a missing local record just means a label-only card, so a failure
// here (e.g. userData unavailable) must never break the inject that called it.
export function recordInject(entry: InjectLogEntry): void {
  try {
    const log = readInjectLog()
    log.records[entry.tokenId] = entry
    // A re-injected id is no longer "deleted from memory".
    log.hidden = log.hidden.filter((id) => id !== entry.tokenId)
    write(log)
  } catch { /* best effort */ }
}

// "Delete from memory": drop the local record and remember the id as hidden so a
// token with no local record (injected elsewhere) also disappears from the UI.
export function forgetToken(tokenId: string): void {
  try {
    const log = readInjectLog()
    delete log.records[tokenId]
    if (!log.hidden.includes(tokenId)) log.hidden.push(tokenId)
    write(log)
  } catch { /* best effort */ }
}

export { EMPTY_INJECT_LOG }
