import { describe, it, expect } from 'vitest'
import { unwrapIpcError } from '../../src/preload/ipcError'

describe('unwrapIpcError', () => {
  it('strips Electron\'s ipcMain.handle wrapper and the re-serialized error name', () => {
    // This is the exact string Electron produces when a main-side handler
    // rejects with `new Error('Label is already taken.')` on the
    // 'wildcard:claim' channel -- not a format we invented for the test.
    const electronRejection = new Error(
      "Error invoking remote method 'wildcard:claim': Error: Label is already taken."
    )
    expect(unwrapIpcError(electronRejection).message).toBe('Label is already taken.')
  })

  it('passes a message with no Electron prefix through untouched', () => {
    expect(unwrapIpcError(new Error('Label is already taken.')).message).toBe('Label is already taken.')
  })

  it('coerces a non-Error rejection to an Error', () => {
    const result = unwrapIpcError('boom')
    expect(result).toBeInstanceOf(Error)
    expect(result.message).toBe('boom')
  })
})
