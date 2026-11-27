import { describe, it, expect } from 'vitest'
import { deflateSync } from 'node:zlib'
import { buildLoginHandshake, buildLoginStart, readLoginPacket } from '../../src/main/diagnose/loginCodec'

const uuid = Buffer.alloc(16, 0xab)
// body (after the length prefix) of a Login Start
const body = (b: Buffer): Buffer => b.subarray(1)
const nameBytes = Buffer.concat([Buffer.from([5]), Buffer.from('steve')])

describe('buildLoginHandshake', () => {
  it('sets next state 2 (login) and the given protocol', () => {
    const b = buildLoginHandshake('mc.example', 25565, 767)
    // [len][0x00][varint 767 = ff 05][9 'mc.example'?]
    expect(b[1]).toBe(0x00)
    expect([...b.subarray(2, 4)]).toEqual([0xff, 0x05])
    expect(b[b.length - 1]).toBe(0x02)
  })
})

describe('buildLoginStart', () => {
  it('< 759: name only', () => {
    expect(body(buildLoginStart('steve', 758, uuid))).toEqual(Buffer.concat([Buffer.from([0x00]), nameBytes]))
  })
  it('759: name + no signature', () => {
    expect(body(buildLoginStart('steve', 759, uuid))).toEqual(Buffer.concat([Buffer.from([0x00]), nameBytes, Buffer.from([0])]))
  })
  it('760: name + no signature + no uuid', () => {
    expect(body(buildLoginStart('steve', 760, uuid))).toEqual(Buffer.concat([Buffer.from([0x00]), nameBytes, Buffer.from([0, 0])]))
  })
  it('761-763: name + no uuid', () => {
    for (const p of [761, 762, 763]) expect(body(buildLoginStart('steve', p, uuid))).toEqual(Buffer.concat([Buffer.from([0x00]), nameBytes, Buffer.from([0])]))
  })
  it('>= 764: name + uuid', () => {
    expect(body(buildLoginStart('steve', 767, uuid))).toEqual(Buffer.concat([Buffer.from([0x00]), nameBytes, uuid]))
  })
})

const frame = (b: Buffer): Buffer => Buffer.concat([Buffer.from([b.length]), b])
const str = (s: string): Buffer => Buffer.concat([Buffer.from([s.length]), Buffer.from(s)])

describe('readLoginPacket', () => {
  it('decodes disconnect, encryption, success, compression and plugin request', () => {
    expect(readLoginPacket(frame(Buffer.concat([Buffer.from([0x00]), str('"bye"')])), false)?.packet).toEqual({ kind: 'disconnect', reason: '"bye"' })
    expect(readLoginPacket(frame(Buffer.from([0x01, 0x00])), false)?.packet).toEqual({ kind: 'encryption' })
    expect(readLoginPacket(frame(Buffer.from([0x02])), false)?.packet).toEqual({ kind: 'success' })
    expect(readLoginPacket(frame(Buffer.from([0x03, 0x80, 0x02])), false)?.packet).toEqual({ kind: 'compression', threshold: 256 })
    expect(readLoginPacket(frame(Buffer.concat([Buffer.from([0x04, 0x01]), str('velocity:player_info')])), false)?.packet)
      .toEqual({ kind: 'plugin', channel: 'velocity:player_info' })
  })
  it('returns null until the whole packet has arrived', () => {
    const p = frame(Buffer.from([0x02]))
    expect(readLoginPacket(p.subarray(0, 1), false)).toBeNull()
  })
  it('reads compressed framing: dataLength 0 (uncompressed) and zlib', () => {
    const plain = Buffer.concat([Buffer.from([0x00]), Buffer.from([0x02])]) // dataLength 0, id success
    expect(readLoginPacket(frame(plain), true)?.packet).toEqual({ kind: 'success' })
    const inner = Buffer.concat([Buffer.from([0x04, 0x01]), str('fml:loginwrapper')])
    const z = deflateSync(inner)
    const comp = Buffer.concat([Buffer.from([inner.length]), z])
    expect(readLoginPacket(frame(comp), true)?.packet).toEqual({ kind: 'plugin', channel: 'fml:loginwrapper' })
  })
  it('reports the consumed byte count', () => {
    const two = Buffer.concat([frame(Buffer.from([0x03, 0x00])), frame(Buffer.from([0x02]))])
    expect(readLoginPacket(two, false)?.consumed).toBe(3)
  })
})

describe('readLoginPacket limits (hostile servers)', () => {
  it('rejects a frame longer than the protocol maximum instead of waiting for it', () => {
    // VarInt 0x7fffffff = ff ff ff ff 07
    expect(() => readLoginPacket(Buffer.from([0xff, 0xff, 0xff, 0xff, 0x07]), false)).toThrow(/too large/)
  })
  it('caps zlib output (decompression bomb)', () => {
    const big = deflateSync(Buffer.alloc(8 * 1024 * 1024))
    const body = Buffer.concat([Buffer.from([0x80, 0x80, 0x80, 0x04]), big]) // dataLength VarInt 8 MiB
    const lenVar = (n: number): Buffer => { const out: number[] = []; let v = n; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; out.push(b) } while (v); return Buffer.from(out) }
    expect(() => readLoginPacket(Buffer.concat([lenVar(body.length), body]), true)).toThrow()
  })
})

describe('readLoginPacket malformed length', () => {
  it('throws on a VarInt longer than 5 bytes instead of waiting for more data', () => {
    expect(() => readLoginPacket(Buffer.from([0x80, 0x80, 0x80, 0x80, 0x80, 0x01]), false)).toThrow()
  })
  it('still waits on a truncated but valid VarInt', () => {
    expect(readLoginPacket(Buffer.from([0x80]), false)).toBeNull()
  })
})
