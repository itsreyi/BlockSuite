import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync, rmSync } from 'fs'
import { join } from 'path'
import type { UserDto } from '@blocksuite2/contracts'

export interface StoredSession { token: string; user: UserDto }

const storedFile = (): string => join(app.getPath('userData'), 'auth-session.bin')

export async function saveStored(session: StoredSession): Promise<void> {
  const json = JSON.stringify(session)
  const buf = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(json)
    : Buffer.from(json, 'utf8')
  writeFileSync(storedFile(), buf)
}

export async function loadStored(): Promise<StoredSession | null> {
  const path = storedFile()
  if (!existsSync(path)) return null
  try {
    const buf = readFileSync(path)
    const json = safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(buf)
      : buf.toString('utf8')
    return JSON.parse(json) as StoredSession
  } catch {
    return null
  }
}

export async function clearStored(): Promise<void> {
  const path = storedFile()
  if (existsSync(path)) rmSync(path)
}
