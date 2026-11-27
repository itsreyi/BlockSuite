import { describe, it, expect } from 'vitest'
import { nest } from '../../src/main/modinject/injectorEngine'
import { readZip, writeZip, textOf, bytesOf } from '../../src/main/modinject/zip'

const PAYLOAD_NAME = 'META-INF/jars/blocksuite-modinject-1.21.11.jar'
const payload = bytesOf('PAYLOAD-BYTES')

function carrierJar(fabricMod: object, extra: Record<string, Uint8Array> = {}) {
  return writeZip({ 'fabric.mod.json': bytesOf(JSON.stringify(fabricMod)), 'assets/x.png': bytesOf('img'), ...extra })
}

describe('nest', () => {
  it('nests the payload and adds a jars entry, keeping carrier identity', () => {
    const out = readZip(nest(carrierJar({ id: 'cool', name: 'Cool', depends: { minecraft: '1.21.11' } }), payload, '1.21.11'))
    expect(textOf(out[PAYLOAD_NAME])).toBe('PAYLOAD-BYTES')
    const fm = JSON.parse(textOf(out['fabric.mod.json']))
    expect(fm.id).toBe('cool')
    expect(fm.name).toBe('Cool')
    expect(fm.jars).toEqual([{ file: PAYLOAD_NAME }])
    expect(out['assets/x.png']).toBeDefined()
  })

  it('appends to an existing unrelated jars array', () => {
    const out = readZip(nest(carrierJar({ id: 'c', name: 'C', jars: [{ file: 'META-INF/jars/other.jar' }] }, { 'META-INF/jars/other.jar': bytesOf('o') }), payload, '1.21.11'))
    const fm = JSON.parse(textOf(out['fabric.mod.json']))
    expect(fm.jars).toContainEqual({ file: 'META-INF/jars/other.jar' })
    expect(fm.jars).toContainEqual({ file: PAYLOAD_NAME })
    expect(out['META-INF/jars/other.jar']).toBeDefined()
  })

  it('does not delete an unrelated jar that merely shares the prefix stem', () => {
    const other = 'META-INF/jars/blocksuite-modinjector-1.0.jar'
    const out = readZip(nest(carrierJar({ id: 'c', name: 'C', jars: [{ file: other }] }, { [other]: bytesOf('o') }), payload, '1.21.11'))
    expect(out[other]).toBeDefined()
    expect(JSON.parse(textOf(out['fabric.mod.json'])).jars).toContainEqual({ file: other })
  })

  it('replaces a stale blocksuite-modinject nested jar on re-inject', () => {
    const already = readZip(nest(carrierJar({ id: 'c', name: 'C' }), bytesOf('OLD'), '1.21.4'))
    const reinjected = readZip(nest(writeZip(already), payload, '1.21.11'))
    const nestedPayloads = Object.keys(reinjected).filter((k) => k.startsWith('META-INF/jars/blocksuite-modinject'))
    expect(nestedPayloads).toEqual([PAYLOAD_NAME])
    const fm = JSON.parse(textOf(reinjected['fabric.mod.json']))
    const ours = fm.jars.filter((j: { file: string }) => j.file.includes('blocksuite-modinject'))
    expect(ours).toEqual([{ file: PAYLOAD_NAME }])
  })
})
