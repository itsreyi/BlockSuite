import { describe, it, expect, vi } from 'vitest'
import { parseSseChunk, createCaptureStream, type StreamOpener } from '../../src/main/capture/captureStream'
import type { CaptureEventDto } from '@blocksuite2/contracts'

const dto = (uuid: string): CaptureEventDto => ({
  type: 'chat', playerUuid: uuid, username: 'A', playerIp: null, skin: null, message: 'hi', command: null, focused: null, occurredAt: 't', module: 'reverse-proxy', serverHost: null, sessionMillis: null, locationKind: null, worldName: null
})
const frame = (e: CaptureEventDto): string => `data: ${JSON.stringify(e)}\n\n`

describe('parseSseChunk', () => {
  it('parses a single complete event', () => {
    const r = parseSseChunk('', frame(dto('p1')))
    expect(r.rest).toBe('')
    expect(r.events).toEqual([JSON.stringify(dto('p1'))])
  })
  it('holds a partial event in rest until completed', () => {
    const full = frame(dto('p1'))
    const r1 = parseSseChunk('', full.slice(0, 10))
    expect(r1.events).toEqual([])
    const r2 = parseSseChunk(r1.rest, full.slice(10))
    expect(r2.events).toEqual([JSON.stringify(dto('p1'))])
  })
  it('parses multiple events in one chunk and ignores comments', () => {
    const r = parseSseChunk('', ': ping\n\n' + frame(dto('p1')) + frame(dto('p2')))
    expect(r.events).toEqual([JSON.stringify(dto('p1')), JSON.stringify(dto('p2'))])
  })
})

function fakeOpener() {
  const calls: Array<{ url: string; token: string; onChunk: (s: string) => void; onStatus: (n: number) => void; onClose: () => void; cancelled: boolean }> = []
  const open: StreamOpener = (o) => { const c = { ...o, cancelled: false }; calls.push(c); return () => { c.cancelled = true } }
  return { open, calls }
}

describe('createCaptureStream', () => {
  it('start opens the stream URL with the bearer and forwards parsed events', () => {
    const { open, calls } = fakeOpener()
    const events: CaptureEventDto[] = []
    const s = createCaptureStream({ open, controlPlaneUrl: 'http://cp', getToken: () => 'sess', onEvent: (e) => events.push(e), onUnauthorized: () => {} })
    s.start()
    expect(calls[0].url).toBe('http://cp/ingest/stream')
    expect(calls[0].token).toBe('sess')
    calls[0].onStatus(200)
    calls[0].onChunk(frame(dto('p1')))
    expect(events).toEqual([dto('p1')])
  })

  it('defaults to /ingest/stream but uses a custom path when given (Mod Injector)', () => {
    const a = fakeOpener()
    createCaptureStream({ open: a.open, controlPlaneUrl: 'http://cp', getToken: () => 's', onEvent: () => {}, onUnauthorized: () => {} }).start()
    expect(a.calls[0].url).toBe('http://cp/ingest/stream')

    const b = fakeOpener()
    createCaptureStream({ open: b.open, controlPlaneUrl: 'http://cp', getToken: () => 's', onEvent: () => {}, onUnauthorized: () => {}, path: '/modinject/live' }).start()
    expect(b.calls[0].url).toBe('http://cp/modinject/live')
  })

  it('a 401 calls onUnauthorized and does not reconnect', () => {
    vi.useFakeTimers()
    const { open, calls } = fakeOpener()
    const onUnauthorized = vi.fn()
    const s = createCaptureStream({ open, controlPlaneUrl: 'http://cp', getToken: () => 'sess', onEvent: () => {}, onUnauthorized })
    s.start()
    calls[0].onStatus(401)
    vi.advanceTimersByTime(60_000)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(calls).toHaveLength(1) // no reconnect
    vi.useRealTimers()
  })

  it('reconnects with backoff after a drop', () => {
    vi.useFakeTimers()
    const { open, calls } = fakeOpener()
    const s = createCaptureStream({ open, controlPlaneUrl: 'http://cp', getToken: () => 'sess', onEvent: () => {}, onUnauthorized: () => {}, random: () => 0.5 })
    s.start()
    calls[0].onStatus(200)
    calls[0].onClose()          // dropped
    vi.advanceTimersByTime(10_000)
    expect(calls.length).toBeGreaterThanOrEqual(2) // reconnected
    vi.useRealTimers()
  })

  it('stop cancels an open stream and prevents reconnect', () => {
    vi.useFakeTimers()
    const { open, calls } = fakeOpener()
    const s = createCaptureStream({ open, controlPlaneUrl: 'http://cp', getToken: () => 'sess', onEvent: () => {}, onUnauthorized: () => {} })
    s.start()
    calls[0].onStatus(200)
    s.stop()
    expect(calls[0].cancelled).toBe(true)
    calls[0].onClose()
    vi.advanceTimersByTime(60_000)
    expect(calls).toHaveLength(1) // stop() prevents reconnect
    vi.useRealTimers()
  })
})
