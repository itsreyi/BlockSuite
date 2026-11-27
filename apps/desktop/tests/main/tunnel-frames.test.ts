import { describe, it, expect } from 'vitest'
import { OP_NEW_CONN, OP_PONG, OP_CLOSE, OP_PING, CLOSE_REPLACED } from '@blocksuite2/protocol'
import { encodePing, decodeFrames } from '../../src/main/tunnel/frames'

function closeFrame(reason: number, message: string): Buffer {
  const msg = Buffer.from(message, 'utf8')
  const out = Buffer.alloc(4 + msg.length)
  out[0] = OP_CLOSE
  out[1] = reason
  out.writeUInt16BE(msg.length, 2)
  msg.copy(out, 4)
  return out
}

function newConnFrame(id: bigint): Buffer {
  const out = Buffer.alloc(9)
  out[0] = OP_NEW_CONN
  out.writeBigUInt64BE(id, 1)
  return out
}

describe('encodePing', () => {
  it('frames the token the way the relay reads it', () => {
    const frame = encodePing('abc')
    expect(frame[0]).toBe(OP_PING)
    expect(frame.readUInt16BE(1)).toBe(3)
    expect(frame.subarray(3).toString('utf8')).toBe('abc')
  })
})

describe('decodeFrames', () => {
  it('decodes a pong', () => {
    const { frames, rest } = decodeFrames(Buffer.from([OP_PONG]))
    expect(frames).toEqual([{ kind: 'pong' }])
    expect(rest.length).toBe(0)
  })

  it('decodes a new-conn with its id', () => {
    const { frames } = decodeFrames(newConnFrame(42n))
    expect(frames).toEqual([{ kind: 'new-conn', id: 42n }])
  })

  it('decodes a close frame with its reason and message', () => {
    const { frames } = decodeFrames(closeFrame(CLOSE_REPLACED, 'taken over'))
    expect(frames).toEqual([{ kind: 'close', reason: CLOSE_REPLACED, message: 'taken over' }])
  })

  it('decodes several frames arriving in one chunk', () => {
    const { frames, rest } = decodeFrames(Buffer.concat([
      Buffer.from([OP_PONG]), newConnFrame(7n), Buffer.from([OP_PONG])
    ]))
    expect(frames.map((f) => f.kind)).toEqual(['pong', 'new-conn', 'pong'])
    expect(rest.length).toBe(0)
  })

  it('keeps a partial frame for the next chunk instead of guessing', () => {
    const whole = closeFrame(CLOSE_REPLACED, 'taken over')
    const { frames, rest } = decodeFrames(whole.subarray(0, 6))
    expect(frames).toEqual([])
    expect(rest.length).toBe(6)
    const second = decodeFrames(Buffer.concat([rest, whole.subarray(6)]))
    expect(second.frames).toEqual([{ kind: 'close', reason: CLOSE_REPLACED, message: 'taken over' }])
  })

  it('reports an unknown opcode rather than silently dropping the stream', () => {
    expect(() => decodeFrames(Buffer.from([0x7f]))).toThrow(/unknown opcode/i)
  })
})
