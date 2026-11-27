import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'node:events'

// A stand-in for electron's net.request: it captures the URL and lets each
// test drive the response/error the real network would produce.
class FakeRequest extends EventEmitter {
  aborted = false
  end = vi.fn()
  abort = vi.fn(() => { this.aborted = true })
}

const request = vi.fn()
vi.mock('electron', () => ({ net: { request: (opts: unknown) => request(opts) } }))

const { checkConnectivity } = await import('../../src/main/services/net')

beforeEach(() => { request.mockReset() })

function probe(url: string): { req: FakeRequest; result: Promise<boolean> } {
  const req = new FakeRequest()
  request.mockReturnValue(req)
  return { req, result: checkConnectivity(url) }
}

describe('checkConnectivity', () => {
  it('probes /health on the configured control plane, not a fixed hostname', async () => {
    const { req, result } = probe('http://127.0.0.1:8080')
    expect(request).toHaveBeenCalledWith({ method: 'GET', url: 'http://127.0.0.1:8080/health' })
    req.emit('response', { statusCode: 200 })
    expect(await result).toBe(true)
  })

  it('is offline when the request errors', async () => {
    const { req, result } = probe('http://127.0.0.1:8080')
    req.emit('error', new Error('ECONNREFUSED'))
    expect(await result).toBe(false)
  })

  it('is offline when the control plane answers with a server error', async () => {
    const { req, result } = probe('http://127.0.0.1:8080')
    req.emit('response', { statusCode: 502 })
    expect(await result).toBe(false)
  })

  it('resolves once: a late error after a good response cannot flip the result', async () => {
    const { req, result } = probe('http://127.0.0.1:8080')
    req.emit('response', { statusCode: 200 })
    req.emit('error', new Error('socket hang up'))
    expect(await result).toBe(true)
  })

  it('gives up after the timeout', async () => {
    vi.useFakeTimers()
    try {
      const { result } = probe('http://127.0.0.1:8080')
      await vi.advanceTimersByTimeAsync(5000)
      expect(await result).toBe(false)
    } finally { vi.useRealTimers() }
  })
})
