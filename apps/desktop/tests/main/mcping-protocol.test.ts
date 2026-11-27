import { describe, it, expect } from 'vitest'
import {
  writeVarInt, readVarInt, buildHandshake, buildStatusRequest, parseStatusResponse, flattenMotd, parseMotd
} from '../../src/main/mcping/protocol'

describe('VarInt', () => {
  it('round-trips values', () => {
    for (const n of [0, 1, 127, 128, 255, 2097151, 2147483647]) {
      const buf = writeVarInt(n)
      expect(readVarInt(buf, 0)).toEqual({ value: n, size: buf.length })
    }
  })
  it('encodes 127 in one byte and 128 in two', () => {
    expect([...writeVarInt(127)]).toEqual([0x7f])
    expect([...writeVarInt(128)]).toEqual([0x80, 0x01])
  })
})

describe('packets', () => {
  it('buildStatusRequest is length-prefixed empty 0x00', () => {
    expect([...buildStatusRequest()]).toEqual([0x01, 0x00])
  })
  it('buildHandshake carries id, host, port, next-state', () => {
    const pkt = buildHandshake('mc.example.net', 25565)
    const len = readVarInt(pkt, 0)
    expect(pkt.length).toBe(len.size + len.value) // outer length correct
    let off = len.size
    const id = readVarInt(pkt, off); off += id.size
    expect(id.value).toBe(0x00)
    off += readVarInt(pkt, off).size            // skip protocol version varint
    const hostLen = readVarInt(pkt, off); off += hostLen.size
    expect(pkt.toString('utf8', off, off + hostLen.value)).toBe('mc.example.net')
    off += hostLen.value
    expect(pkt.readUInt16BE(off)).toBe(25565); off += 2
    expect(readVarInt(pkt, off).value).toBe(1)  // next-state = status
  })
})

describe('parseStatusResponse', () => {
  function frame(json: string): Buffer {
    const body = Buffer.concat([writeVarInt(0x00), writeVarInt(Buffer.byteLength(json)), Buffer.from(json, 'utf8')])
    return Buffer.concat([writeVarInt(body.length), body])
  }
  it('returns null for a partial buffer', () => {
    const full = frame('{"a":1}')
    expect(parseStatusResponse(full.subarray(0, 2))).toBeNull()
  })
  it('parses a complete packet and reports bytes consumed', () => {
    const full = frame('{"hello":"world"}')
    expect(parseStatusResponse(full)).toEqual({ json: '{"hello":"world"}', consumed: full.length })
  })
})

describe('flattenMotd', () => {
  it('handles a plain string', () => { expect(flattenMotd('Hello')).toBe('Hello') })
  it('handles a chat component with extra and strips color codes', () => {
    expect(flattenMotd({ text: '§aHi ', extra: [{ text: 'there' }, ' now'] })).toBe('Hi there now')
  })
  it('returns empty for an unknown shape', () => { expect(flattenMotd(42)).toBe('') })
})

describe('parseMotd', () => {
  it('parses legacy § colour + format codes into styled runs', () => {
    expect(parseMotd('§aHi §lthere')).toEqual([
      { text: 'Hi ', color: '#55ff55' },
      { text: 'there', color: '#55ff55', bold: true }
    ])
  })
  it('a colour code resets prior formatting', () => {
    expect(parseMotd('§lBold§rplain')).toEqual([
      { text: 'Bold', bold: true },
      { text: 'plain' }
    ])
  })
  it('parses chat components with named colours and flags, and nested extra', () => {
    expect(parseMotd({ text: 'A', color: 'red', bold: true, extra: [{ text: 'B', color: 'blue' }] })).toEqual([
      { text: 'A', color: '#ff5555', bold: true },
      { text: 'B', color: '#5555ff', bold: true }
    ])
  })
  it('keeps newlines inside a run', () => {
    expect(parseMotd('line1\nline2')).toEqual([{ text: 'line1\nline2' }])
  })
})
