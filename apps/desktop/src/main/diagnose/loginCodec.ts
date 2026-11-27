// Minimal Minecraft login-state codec for the diagnostics probe: just enough
// to say who we are and read the server's first answer. Pure, no sockets.
import { inflateSync } from 'node:zlib'
import { writeVarInt, readVarInt } from '../mcping/protocol'

export const FALLBACK_PROTOCOL = 767 // 1.21: used when the server reports none
// Protocol maximum for one packet (2^21 - 1). Anything larger is hostile or
// not Minecraft: fail instead of buffering it.
const MAX_PACKET = 2097151

const str = (s: string): Buffer => { const b = Buffer.from(s, 'utf8'); return Buffer.concat([writeVarInt(b.length), b]) }
const packet = (body: Buffer): Buffer => Buffer.concat([writeVarInt(body.length), body])

export function buildLoginHandshake(host: string, port: number, protocol: number): Buffer {
  const portBuf = Buffer.alloc(2)
  portBuf.writeUInt16BE(port & 0xffff, 0)
  return packet(Buffer.concat([writeVarInt(0x00), writeVarInt(protocol), str(host), portBuf, writeVarInt(2)]))
}

export function buildLoginStart(name: string, protocol: number, uuid: Buffer): Buffer {
  const parts = [writeVarInt(0x00), str(name)]
  if (protocol >= 764) parts.push(uuid)
  else if (protocol >= 761) parts.push(Buffer.from([0]))          // has UUID: false
  else if (protocol === 760) parts.push(Buffer.from([0, 0]))      // has sig data: false, has UUID: false
  else if (protocol === 759) parts.push(Buffer.from([0]))         // has sig data: false
  return packet(Buffer.concat(parts))
}

export type LoginPacket =
  | { kind: 'disconnect'; reason: string }
  | { kind: 'encryption' }
  | { kind: 'success' }
  | { kind: 'compression'; threshold: number }
  | { kind: 'plugin'; channel: string }
  | { kind: 'other'; id: number }

function decodeBody(b: Buffer): LoginPacket {
  const id = readVarInt(b, 0)
  let off = id.size
  switch (id.value) {
    case 0x00: { const n = readVarInt(b, off); off += n.size; return { kind: 'disconnect', reason: b.toString('utf8', off, off + n.value) } }
    case 0x01: return { kind: 'encryption' }
    case 0x02: return { kind: 'success' }
    case 0x03: return { kind: 'compression', threshold: readVarInt(b, off).value }
    case 0x04: {
      off += readVarInt(b, off).size // message id
      const n = readVarInt(b, off); off += n.size
      return { kind: 'plugin', channel: b.toString('utf8', off, off + n.value) }
    }
    default: return { kind: 'other', id: id.value }
  }
}

export function readLoginPacket(buf: Buffer, compressed: boolean): { packet: LoginPacket; consumed: number } | null {
  let len: { value: number; size: number }
  // Fewer than 5 bytes may just be an unfinished VarInt; 5 or more that still
  // do not decode are malformed, so fail now instead of waiting for a timeout.
  try { len = readVarInt(buf, 0) } catch (err) { if (buf.length >= 5) throw err; return null }
  if (len.value > MAX_PACKET || len.value < 0) throw new Error('login packet too large')
  const total = len.size + len.value
  if (buf.length < total) return null
  let body = buf.subarray(len.size, total)
  if (compressed) {
    const dataLen = readVarInt(body, 0)
    if (dataLen.value > MAX_PACKET || dataLen.value < 0) throw new Error('login packet too large')
    body = dataLen.value === 0 ? body.subarray(dataLen.size) : inflateSync(body.subarray(dataLen.size), { maxOutputLength: MAX_PACKET })
  }
  return { packet: decodeBody(body), consumed: total }
}
