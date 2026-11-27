import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { InjectError } from './types'

export function readZip(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes)
  } catch {
    throw new InjectError('NotFabric', 'file is not a readable jar/zip')
  }
}

export function writeZip(entries: Record<string, Uint8Array>): Uint8Array {
  return zipSync(entries)
}

export function textOf(bytes: Uint8Array): string {
  return strFromU8(bytes)
}

export function bytesOf(text: string): Uint8Array {
  return strToU8(text)
}
