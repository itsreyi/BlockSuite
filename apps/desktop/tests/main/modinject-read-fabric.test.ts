// apps/desktop/tests/main/modinject-read-fabric.test.ts
import { describe, it, expect } from 'vitest'
import { readFabricMod } from '../../src/main/modinject/injectorEngine'
import { writeZip, bytesOf } from '../../src/main/modinject/zip'
import { InjectError } from '../../src/main/modinject/types'

function carrier(fabricModJson: object | null, extra: Record<string, Uint8Array> = {}) {
  const entries: Record<string, Uint8Array> = { 'assets/foo.txt': bytesOf('x'), ...extra }
  if (fabricModJson) entries['fabric.mod.json'] = bytesOf(JSON.stringify(fabricModJson))
  return writeZip(entries)
}

describe('readFabricMod', () => {
  it('reads id, name and a string depends.minecraft as a one-element array', () => {
    const info = readFabricMod(carrier({ id: 'cool', name: 'Cool Mod', depends: { minecraft: '1.21.11' } }))
    expect(info.id).toBe('cool')
    expect(info.name).toBe('Cool Mod')
    expect(info.minecraftDepends).toEqual(['1.21.11'])
  })

  it('reads an array depends.minecraft as-is', () => {
    const info = readFabricMod(carrier({ id: 'x', name: 'X', depends: { minecraft: ['>=1.21', '<1.22'] } }))
    expect(info.minecraftDepends).toEqual(['>=1.21', '<1.22'])
  })

  it('returns an empty depends array when depends.minecraft is absent', () => {
    const info = readFabricMod(carrier({ id: 'x', name: 'X' }))
    expect(info.minecraftDepends).toEqual([])
  })

  it('throws NotFabric when there is no fabric.mod.json', () => {
    try {
      readFabricMod(carrier(null))
      throw new Error('should have thrown')
    } catch (e) {
      expect((e as InjectError).code).toBe('NotFabric')
    }
  })

  it.each(['null', '[]', '5', '"s"'])('throws NotFabric when the fabric.mod.json root is %s', (root) => {
    const jar = writeZip({ 'fabric.mod.json': bytesOf(root) })
    try {
      readFabricMod(jar)
      throw new Error('should have thrown')
    } catch (e) {
      expect(e).toBeInstanceOf(InjectError)
      expect((e as InjectError).code).toBe('NotFabric')
    }
  })

  it('throws NotFabric on non-zip bytes', () => {
    try {
      readFabricMod(new Uint8Array([9, 9, 9]))
      throw new Error('should have thrown')
    } catch (e) {
      expect((e as InjectError).code).toBe('NotFabric')
    }
  })
})
