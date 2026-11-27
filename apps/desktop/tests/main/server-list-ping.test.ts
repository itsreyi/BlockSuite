import { describe, it, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { pingDestination, errnoKind } from '../../src/main/mcping/serverListPing'
import { createServer, type Server } from 'node:net'
import { writeVarInt } from '../../src/main/mcping/protocol'

// A fake node:net Socket the test drives by emitting events.
class FakeSocket extends EventEmitter {
  written: Buffer[] = []
  destroyed = false
  write(b: Buffer): boolean { this.written.push(b); return true }
  destroy(): void { this.destroyed = true }
}

function statusFrame(json: string): Buffer {
  const body = Buffer.concat([writeVarInt(0x00), writeVarInt(Buffer.byteLength(json)), Buffer.from(json, 'utf8')])
  return Buffer.concat([writeVarInt(body.length), body])
}

const SAMPLE = JSON.stringify({
  version: { name: '1.21' },
  players: { online: 3, max: 20 },
  description: { text: 'Hello' },
  favicon: 'data:image/png;base64,AAAA'
})

describe('pingDestination', () => {
  it('resolves reachable status with mapped fields and latency', async () => {
    const sock = new FakeSocket()
    let t = 1000
    const p = pingDestination('h', 25565, {
      connect: () => sock as never,
      now: () => t
    })
    sock.emit('connect')
    t = 1042
    sock.emit('data', statusFrame(SAMPLE))
    const s = await p
    expect(s).toEqual({
      reachable: true, latencyMs: 42, motd: 'Hello', motdRuns: [{ text: 'Hello' }],
      playersOnline: 3, playersMax: 20, favicon: 'data:image/png;base64,AAAA', version: '1.21', error: null,
      errorKind: null, protocol: null, modded: false
    })
    expect(sock.destroyed).toBe(true)
    expect(sock.written.length).toBe(2) // handshake + status request
  })

  it('parses a response split across two data events', async () => {
    const sock = new FakeSocket()
    const p = pingDestination('h', 25565, { connect: () => sock as never, now: () => 0 })
    sock.emit('connect')
    const frame = statusFrame(SAMPLE)
    sock.emit('data', frame.subarray(0, 3))
    sock.emit('data', frame.subarray(3))
    const s = await p
    expect(s.reachable).toBe(true)
  })

  it('resolves unreachable on socket error', async () => {
    const sock = new FakeSocket()
    const p = pingDestination('h', 25565, { connect: () => sock as never })
    sock.emit('error', new Error('ECONNREFUSED'))
    const s = await p
    expect(s).toMatchObject({ reachable: false, error: 'ECONNREFUSED', latencyMs: null })
  })

  it('resolves unreachable on timeout', async () => {
    vi.useFakeTimers()
    const sock = new FakeSocket()
    const p = pingDestination('h', 25565, { connect: () => sock as never, timeoutMs: 100 })
    vi.advanceTimersByTime(100)
    const s = await p
    expect(s.reachable).toBe(false)
    expect(s.error).toBe('timeout')
    vi.useRealTimers()
  })

  it('settles only once (late event ignored)', async () => {
    const sock = new FakeSocket()
    const p = pingDestination('h', 25565, { connect: () => sock as never, now: () => 0 })
    sock.emit('connect')
    sock.emit('data', statusFrame(SAMPLE))
    sock.emit('close') // after already resolved
    const s = await p
    expect(s.reachable).toBe(true)
  })

  it('resolves unreachable when connect throws synchronously', async () => {
    const s = await pingDestination('h', 25565, { connect: () => { throw new Error('bad port') } })
    expect(s).toMatchObject({ reachable: false, error: 'bad port', latencyMs: null })
  })

  it('drops a non-data favicon (only data:image/ URIs are kept)', async () => {
    const sock = new FakeSocket()
    const p = pingDestination('h', 25565, { connect: () => sock as never, now: () => 0 })
    sock.emit('connect')
    sock.emit('data', statusFrame(JSON.stringify({
      version: { name: '1.21' }, players: { online: 1, max: 2 },
      description: 'hi', favicon: 'http://evil.example/beacon.png'
    })))
    const s = await p
    expect(s.reachable).toBe(true)
    expect(s.favicon).toBeNull()
  })
})

describe('errnoKind', () => {
  const err = (code: string): NodeJS.ErrnoException => Object.assign(new Error(code), { code })
  it('maps socket error codes to kinds', () => {
    expect(errnoKind(err('ENOTFOUND'))).toBe('dns')
    expect(errnoKind(err('EAI_AGAIN'))).toBe('dns')
    expect(errnoKind(err('ECONNREFUSED'))).toBe('refused')
    expect(errnoKind(err('ETIMEDOUT'))).toBe('timeout')
    expect(errnoKind(err('EHOSTUNREACH'))).toBe('unreachable')
    expect(errnoKind(err('ENETUNREACH'))).toBe('unreachable')
    expect(errnoKind(err('ECONNRESET'))).toBe('closed')
    expect(errnoKind(new Error('weird'))).toBe('closed')
  })
})

function serve(onData: (sock: import('node:net').Socket) => void): Promise<{ server: Server; port: number }> {
  return new Promise((resolve) => {
    const server = createServer((s) => s.once('data', () => onData(s)))
    server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as { port: number }).port }))
  })
}
const statusPacket = (json: string): Buffer => {
  const body = Buffer.concat([Buffer.from([0x00]), Buffer.from([json.length]), Buffer.from(json)])
  return Buffer.concat([Buffer.from([body.length]), body])
}

describe('pingDestination structured result', () => {
  it('reports protocol and a modded (Forge) server', async () => {
    const json = '{"version":{"name":"1.20.1","protocol":763},"players":{"online":0,"max":5},"description":"x","forgeData":{"mods":[]}}'
    const { server, port } = await serve((s) => s.end(statusPacket(json)))
    const r = await pingDestination('127.0.0.1', port)
    server.close()
    expect(r.reachable).toBe(true)
    expect(r.protocol).toBe(763)
    expect(r.modded).toBe(true)
  })
  it('classifies a refused connection', async () => {
    const { server, port } = await serve(() => {})
    await new Promise<void>((r) => server.close(() => r()))
    const r = await pingDestination('127.0.0.1', port)
    expect(r.reachable).toBe(false)
    expect(r.errorKind).toBe('refused')
  })
  it('classifies a non-Minecraft answer', async () => {
    const { server, port } = await serve((s) => s.end('HTTP/1.1 400 Bad Request\r\n\r\n'))
    const r = await pingDestination('127.0.0.1', port)
    server.close()
    expect(r.reachable).toBe(false)
    expect(r.errorKind).toBe('not-minecraft')
  })
  it('classifies a timeout', async () => {
    const { server, port } = await serve(() => { /* never answer */ })
    const r = await pingDestination('127.0.0.1', port, { timeoutMs: 200 })
    server.close()
    expect(r.errorKind).toBe('timeout')
  })
})
