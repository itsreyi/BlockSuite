import { describe, it, expect } from 'vitest'
import { jwtVerify, importJWK } from 'jose'
import { readFileSync } from 'node:fs'
import {
  MAGIC, OP_REGISTER, OP_NEW_CONN, OP_DATA_CONN,
  OP_PING, OP_PONG, OP_CLOSE,
  CLOSE_REPLACED, CLOSE_TOKEN_REJECTED, CLOSE_SHUTTING_DOWN, CLOSE_CAPACITY,
  TUNNEL_JWT_ISSUER
} from '../src/index'

const vec = JSON.parse(readFileSync(new URL('../testvectors/tunnel-token.json', import.meta.url), 'utf8'))

describe('protocol', () => {
  it('exposes the magic and opcodes', () => {
    expect(Array.from(MAGIC)).toEqual([0x42, 0x53, 0x32, 0x54])
    expect(OP_REGISTER).toBe(0x01)
    expect(OP_DATA_CONN).toBe(0x03)
  })
  it('the committed test vector is a valid EdDSA token', async () => {
    // reconstruct a public CryptoKey from the raw base64 key via a JWK
    const x = Buffer.from(vec.publicKeyBase64, 'base64').toString('base64url')
    const key = await importJWK({ kty: 'OKP', crv: 'Ed25519', x }, 'EdDSA')
    const { payload } = await jwtVerify(vec.token, key, { issuer: TUNNEL_JWT_ISSUER })
    expect(payload.wildcard).toBe('test123')
    expect(payload.sub).toBe('test-user')
  })
})

describe('control-connection opcodes', () => {
  it('pins the wire numbers, which the Go relay hardcodes too', () => {
    expect(OP_REGISTER).toBe(0x01)
    expect(OP_NEW_CONN).toBe(0x02)
    expect(OP_DATA_CONN).toBe(0x03)
    expect(OP_PING).toBe(0x04)
    expect(OP_PONG).toBe(0x05)
    expect(OP_CLOSE).toBe(0x06)
  })

  it('pins the close reasons', () => {
    expect(CLOSE_REPLACED).toBe(1)
    expect(CLOSE_TOKEN_REJECTED).toBe(2)
    expect(CLOSE_SHUTTING_DOWN).toBe(3)
    expect(CLOSE_CAPACITY).toBe(4)
  })

  it('has no duplicate opcode', () => {
    const ops = [OP_REGISTER, OP_NEW_CONN, OP_DATA_CONN, OP_PING, OP_PONG, OP_CLOSE]
    expect(new Set(ops).size).toBe(ops.length)
  })
})
