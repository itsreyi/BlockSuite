// apps/desktop/tests/main/modinject-zip.test.ts
import { describe, it, expect } from 'vitest'
import { readZip, writeZip, textOf, bytesOf } from '../../src/main/modinject/zip'
import { InjectError } from '../../src/main/modinject/types'

describe('zip helper', () => {
  it('round-trips entries through writeZip then readZip', () => {
    const entries = { 'a.txt': bytesOf('hello'), 'dir/b.json': bytesOf('{"x":1}') }
    const back = readZip(writeZip(entries))
    expect(textOf(back['a.txt'])).toBe('hello')
    expect(textOf(back['dir/b.json'])).toBe('{"x":1}')
  })

  it('throws InjectError(NotFabric) on non-zip bytes', () => {
    try {
      readZip(new Uint8Array([1, 2, 3, 4, 5]))
      throw new Error('should have thrown')
    } catch (e) {
      expect(e).toBeInstanceOf(InjectError)
      expect((e as InjectError).code).toBe('NotFabric')
    }
  })
})
