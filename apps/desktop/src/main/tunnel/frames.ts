import { OP_NEW_CONN, OP_PONG, OP_CLOSE, OP_PING } from '@blocksuite2/protocol'

export type ControlFrame =
  | { kind: 'new-conn'; id: bigint }
  | { kind: 'pong' }
  | { kind: 'close'; reason: number; message: string }

/** `OP_PING | uint16 tokenLen | token` — the relay re-verifies the token on every ping. */
export function encodePing(token: string): Buffer {
  const tok = Buffer.from(token, 'utf8')
  const out = Buffer.alloc(3 + tok.length)
  out[0] = OP_PING
  out.writeUInt16BE(tok.length, 1)
  tok.copy(out, 3)
  return out
}

// decodeFrames consumes whole frames and hands back the tail, so a frame split
// across TCP chunks is completed by the next call rather than dropped.
export function decodeFrames(buf: Buffer): { frames: ControlFrame[]; rest: Buffer } {
  const frames: ControlFrame[] = []
  let off = 0
  for (;;) {
    if (off >= buf.length) break
    const op = buf[off]
    if (op === OP_PONG) {
      frames.push({ kind: 'pong' })
      off += 1
      continue
    }
    if (op === OP_NEW_CONN) {
      if (buf.length - off < 9) break
      frames.push({ kind: 'new-conn', id: buf.readBigUInt64BE(off + 1) })
      off += 9
      continue
    }
    if (op === OP_CLOSE) {
      if (buf.length - off < 4) break
      const len = buf.readUInt16BE(off + 2)
      if (buf.length - off < 4 + len) break
      frames.push({
        kind: 'close',
        reason: buf[off + 1],
        message: buf.subarray(off + 4, off + 4 + len).toString('utf8')
      })
      off += 4 + len
      continue
    }
    // Desynchronised: every later byte would be misread, so refuse loudly
    // rather than silently dropping whatever follows.
    throw new Error(`unknown opcode from the relay: 0x${op.toString(16)}`)
  }
  return { frames, rest: buf.subarray(off) }
}
