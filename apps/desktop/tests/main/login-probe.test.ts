import { describe, it, expect } from 'vitest'
import { createServer, type Socket } from 'node:net'
import { runLoginProbe, probeName } from '../../src/main/diagnose/loginProbe'

const frame = (b: Buffer): Buffer => Buffer.concat([Buffer.from([b.length]), b])
const str = (s: string): Buffer => Buffer.concat([Buffer.from([s.length]), Buffer.from(s)])

async function withServer(reply: (s: Socket) => void, run: (port: number) => Promise<void>): Promise<void> {
  const server = createServer((s) => { s.on('error', () => {}); s.once('data', () => reply(s)) })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
  try { await run((server.address() as { port: number }).port) } finally { server.close() }
}

describe('probeName', () => {
  it('is a valid, randomised Minecraft name', () => {
    const a = probeName(); const b = probeName()
    expect(a).toMatch(/^steve[a-z0-9]{6}$/)
    expect(a).toMatch(/^[A-Za-z0-9_]{3,16}$/)
    expect(a).not.toBe(b)
  })
})

describe('runLoginProbe', () => {
  it('reports a disconnect with its reason', async () => {
    await withServer((s) => s.end(frame(Buffer.concat([Buffer.from([0x00]), str('"no"')]))), async (port) => {
      expect(await runLoginProbe('127.0.0.1', port, 767)).toEqual({ kind: 'disconnect', reason: '"no"' })
    })
  })
  it('reports online mode on an encryption request', async () => {
    await withServer((s) => s.write(frame(Buffer.from([0x01, 0x00]))), async (port) => {
      expect(await runLoginProbe('127.0.0.1', port, 767)).toEqual({ kind: 'online-mode' })
    })
  })
  it('reports the plugin channel of a login plugin request', async () => {
    await withServer((s) => s.write(frame(Buffer.concat([Buffer.from([0x04, 0x01]), str('velocity:player_info')]))), async (port) => {
      expect(await runLoginProbe('127.0.0.1', port, 767)).toEqual({ kind: 'plugin', channel: 'velocity:player_info' })
    })
  })
  it('reads past Set Compression to the decisive packet', async () => {
    await withServer((s) => s.write(Buffer.concat([frame(Buffer.from([0x03, 0x00])), frame(Buffer.from([0x00, 0x02]))])), async (port) => {
      expect(await runLoginProbe('127.0.0.1', port, 763)).toEqual({ kind: 'accepted' })
    })
  })
  it('closes immediately after login success (pre-1.20.2 servers would spawn the player)', async () => {
    let closedAt = 0
    await withServer((s) => { s.on('close', () => { closedAt = Date.now() }); s.write(frame(Buffer.from([0x02]))) }, async (port) => {
      const t0 = Date.now()
      expect(await runLoginProbe('127.0.0.1', port, 754)).toEqual({ kind: 'accepted' })
      await new Promise((r) => setTimeout(r, 50))
      expect(closedAt).toBeGreaterThan(0)
      expect(closedAt - t0).toBeLessThan(1000)
    })
  })
  it('is inconclusive when the server closes without answering', async () => {
    await withServer((s) => s.end(), async (port) => {
      expect((await runLoginProbe('127.0.0.1', port, 767)).kind).toBe('inconclusive')
    })
  })
  it('is inconclusive on timeout', async () => {
    await withServer(() => { /* silent */ }, async (port) => {
      expect((await runLoginProbe('127.0.0.1', port, 767, { timeoutMs: 200 })).kind).toBe('inconclusive')
    })
  })
})

describe('runLoginProbe and Set Compression', () => {
  it('treats Set Compression as accepted without reading further', async () => {
    await withServer((s) => s.write(frame(Buffer.from([0x03, 0x80, 0x02]))), async (port) => {
      const t0 = Date.now()
      expect(await runLoginProbe('127.0.0.1', port, 763, { timeoutMs: 2000 })).toEqual({ kind: 'accepted' })
      expect(Date.now() - t0).toBeLessThan(1000)
    })
  })
})
