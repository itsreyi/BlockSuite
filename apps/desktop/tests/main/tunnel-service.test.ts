import { describe, it, expect, vi } from 'vitest'
import { createTunnelService } from '../../src/main/tunnel/tunnelService'
import type { TunnelStatus } from '@blocksuite2/contracts'

function fakeTunnel(status: TunnelStatus = { state: 'offline' }) {
  return {
    goOnline: vi.fn(async () => {}),
    goOffline: vi.fn(async () => {}),
    status: vi.fn(() => status),
    onStatus: vi.fn(() => () => {})
  }
}

describe('tunnel service', () => {
  it('goOnline brings the tunnel up', async () => {
    const tunnel = fakeTunnel()
    const svc = createTunnelService({ tunnel: tunnel as never })
    await svc.goOnline()
    expect(tunnel.goOnline).toHaveBeenCalled()
  })

  it('goOffline takes the tunnel down', async () => {
    const tunnel = fakeTunnel()
    const svc = createTunnelService({ tunnel: tunnel as never })
    await svc.goOffline()
    expect(tunnel.goOffline).toHaveBeenCalled()
  })

  it('status reports the tunnel status', () => {
    const tunnel = fakeTunnel({ state: 'online' })
    const svc = createTunnelService({ tunnel: tunnel as never })
    expect(svc.status()).toEqual({ state: 'online' })
  })

  it('onStatus passes a status pushed by the underlying tunnel through to the subscriber', () => {
    let push: ((s: TunnelStatus) => void) | undefined
    const tunnel = {
      goOnline: vi.fn(async () => {}),
      goOffline: vi.fn(async () => {}),
      status: vi.fn(() => ({ state: 'offline' }) as TunnelStatus),
      onStatus: vi.fn((cb: (s: TunnelStatus) => void) => { push = cb; return () => {} })
    }
    const svc = createTunnelService({ tunnel: tunnel as never })
    const received: TunnelStatus[] = []
    const unsubscribe = svc.onStatus((s) => received.push(s))
    expect(tunnel.onStatus).toHaveBeenCalled()
    push?.({ state: 'online' })
    expect(received).toEqual([{ state: 'online' }])
    unsubscribe()
  })
})
