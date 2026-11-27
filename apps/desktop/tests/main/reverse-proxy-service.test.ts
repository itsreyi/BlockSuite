import { describe, it, expect, vi } from 'vitest'
import { createReverseProxyService } from '../../src/main/reverseProxy/service'
import type { TunnelStatus } from '@blocksuite2/contracts'
import type { ReverseProxyStatus } from '../../src/shared/reverseProxy'
import type { Diagnosis } from '../../src/shared/diagnostics'

function fakes() {
  let tunnelCb: ((s: TunnelStatus) => void) | null = null
  const tunnel = {
    goOnline: vi.fn(async () => { tunnelCb?.({ state: 'online' }) }),
    goOffline: vi.fn(async () => { tunnelCb?.({ state: 'offline' }) }),
    status: (): TunnelStatus => ({ state: 'offline' }),
    onStatus: (cb: (s: TunnelStatus) => void) => { tunnelCb = cb; return () => { tunnelCb = null } },
    pushStatus: (s: TunnelStatus) => tunnelCb?.(s)
  }
  let exitCb: ((c: number | null) => void) | null = null
  let lineCb: ((l: string) => void) | null = null
  const velocity = {
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    running: () => false,
    sendConsole: vi.fn(() => true),
    onExit: (cb: (c: number | null) => void) => { exitCb = cb; return () => { exitCb = null } },
    onLine: (cb: (l: string) => void) => { lineCb = cb; return () => { lineCb = null } },
    tail: (): string[] => [],
    crash: () => exitCb?.(1),
    say: (l: string) => lineCb?.(l)
  }
  return { tunnel, velocity }
}

const cfg = { destinationHost: 'h', destinationPort: 25565, forwardingMode: 'none' as const, forwardingSecret: null }

describe('reverseProxyService', () => {
  it('starts Velocity before opening the tunnel', async () => {
    const { tunnel, velocity } = fakes()
    const order: string[] = []
    velocity.start.mockImplementation(async () => { order.push('velocity') })
    tunnel.goOnline.mockImplementation(async () => { order.push('tunnel') })
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await svc.goOnline()
    expect(order).toEqual(['velocity', 'tunnel'])
  })

  it('does not open the tunnel when Velocity fails to start', async () => {
    const { tunnel, velocity } = fakes()
    velocity.start.mockRejectedValue(new Error('did not become ready'))
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await expect(svc.goOnline()).rejects.toThrow(/did not become ready/)
    expect(tunnel.goOnline).not.toHaveBeenCalled()
    expect(velocity.stop).toHaveBeenCalled()
    expect(svc.status().state).toBe('error')
  })

  it('rejects when no config is saved', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => null, bindPort: 25577
    })
    await expect(svc.goOnline()).rejects.toThrow(/no destination configured/)
    expect(velocity.start).not.toHaveBeenCalled()
  })

  it('goOffline closes the tunnel then stops Velocity', async () => {
    const { tunnel, velocity } = fakes()
    const order: string[] = []
    tunnel.goOffline.mockImplementation(async () => { order.push('tunnel') })
    velocity.stop.mockImplementation(async () => { order.push('velocity') })
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await svc.goOffline()
    expect(order).toEqual(['tunnel', 'velocity'])
    expect(svc.status().state).toBe('offline')
  })

  it('maps a Velocity crash while online to error', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await svc.goOnline()
    const seen: string[] = []
    svc.onStatus((s) => seen.push(s.state))
    velocity.crash()
    expect(seen).toContain('error')
    expect(tunnel.goOffline).toHaveBeenCalled()
  })

  it('aborts and errors if Velocity dies while the tunnel is opening', async () => {
    const { tunnel, velocity } = fakes()
    tunnel.goOnline.mockImplementation(async () => { velocity.crash() })
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await expect(svc.goOnline()).rejects.toThrow(/stopped unexpectedly/)
    expect(svc.status().state).toBe('error')
    expect(velocity.stop).toHaveBeenCalled()
  })

  it('stops Velocity and clears online when the tunnel dies terminally while online', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await svc.goOnline()
    expect(svc.status().state).toBe('online')

    tunnel.pushStatus({ state: 'offline', message: 'replaced' })

    expect(svc.status().state).toBe('error')
    expect(velocity.stop).toHaveBeenCalled()
  })

  it('rejects with "invalid destination" and never starts Velocity for an empty host', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {},
      loadConfig: async () => ({ ...cfg, destinationHost: '' }), bindPort: 25577
    })
    await expect(svc.goOnline()).rejects.toThrow(/invalid destination/)
    expect(velocity.start).not.toHaveBeenCalled()
  })

  it('rejects with "invalid destination" and never starts Velocity for an out-of-range port', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {},
      loadConfig: async () => ({ ...cfg, destinationPort: 70000 }), bindPort: 25577
    })
    await expect(svc.goOnline()).rejects.toThrow(/invalid destination/)
    expect(velocity.start).not.toHaveBeenCalled()
  })

  it('prepares the plugin before starting Velocity', async () => {
    const { tunnel, velocity } = fakes()
    const order: string[] = []
    const preparePlugin = vi.fn(async () => { order.push('plugin') })
    velocity.start.mockImplementation(async () => { order.push('velocity') })
    tunnel.goOnline.mockImplementation(async () => { order.push('tunnel') })
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await svc.goOnline()
    expect(order).toEqual(['plugin', 'velocity', 'tunnel'])
  })

  it('aborts Go Online (no Velocity, no tunnel) when preparePlugin fails', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => { throw new Error('capture plugin not available') },
      writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await expect(svc.goOnline()).rejects.toThrow(/capture plugin not available/)
    expect(velocity.start).not.toHaveBeenCalled()
    expect(tunnel.goOnline).not.toHaveBeenCalled()
    expect(svc.status().state).toBe('error')
  })

  it('preserves the ApiError type when preparePlugin throws one (so a 401 reaches guardApiErrors)', async () => {
    const { tunnel, velocity } = fakes()
    class FakeApiError extends Error { constructor(public status: number) { super('unauthorized'); this.name = 'ApiError' } }
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => { throw new FakeApiError(401) },
      writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await expect(svc.goOnline()).rejects.toBeInstanceOf(FakeApiError)
    expect(svc.status().state).toBe('error')
  })

  const uuid = '11111111-2222-3333-4444-555555555555'

  it('kickPlayer sends bskick with the configured message once online', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {},
      loadConfig: async () => ({ ...cfg, kickMessage: 'Banned for cheating' }), bindPort: 25577
    })
    await svc.goOnline()
    await svc.kickPlayer(uuid)
    expect(velocity.sendConsole).toHaveBeenCalledWith(`bskick ${uuid} Banned for cheating`)
  })

  it('kickPlayer uses the default message when none is configured', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await svc.goOnline()
    await svc.kickPlayer(uuid)
    expect(velocity.sendConsole).toHaveBeenCalledWith(`bskick ${uuid} You were kicked.`)
  })

  it('kickPlayer rejects when the proxy is offline', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await expect(svc.kickPlayer(uuid)).rejects.toThrow(/offline/)
    expect(velocity.sendConsole).not.toHaveBeenCalled()
  })

  it('kickPlayer rejects an invalid player id', async () => {
    const { tunnel, velocity } = fakes()
    const svc = createReverseProxyService({
      velocity, tunnel, preparePlugin: async () => {}, writeFiles: () => {}, loadConfig: async () => cfg, bindPort: 25577
    })
    await svc.goOnline()
    await expect(svc.kickPlayer('not-a-uuid')).rejects.toThrow(/invalid player id/)
    expect(velocity.sendConsole).not.toHaveBeenCalled()
  })
})

describe('reverseProxyService diagnoses', () => {
  const build = (over: Partial<Parameters<typeof createReverseProxyService>[0]> = {}) => {
    const f = fakes()
    const runtime: Diagnosis[] = []
    const svc = createReverseProxyService({
      velocity: f.velocity, tunnel: f.tunnel, preparePlugin: async () => {}, writeFiles: () => {},
      loadConfig: async () => cfg, bindPort: 25577, onRuntimeDiagnosis: (d) => runtime.push(d), ...over
    })
    const seen: ReverseProxyStatus[] = []
    svc.onStatus((s) => seen.push(s))
    return { ...f, svc, seen, runtime }
  }

  it('an error status carries a diagnosis', async () => {
    const { svc, seen } = build({ loadConfig: async () => null })
    await expect(svc.goOnline()).rejects.toThrow()
    expect(seen.at(-1)).toMatchObject({ state: 'error', diagnosis: { code: 'DEST_NOT_CONFIGURED' } })
  })

  it('a Velocity bind failure in the log explains the startup error', async () => {
    const { svc, seen, velocity } = build()
    velocity.start.mockImplementation(async () => {
      velocity.say("[12:00:00 ERROR]: Can't bind to 127.0.0.1:25577")
      throw new Error('Velocity exited before ready (code 1)')
    })
    await expect(svc.goOnline()).rejects.toThrow()
    expect(seen.at(-1)?.diagnosis?.code).toBe('LOCAL_PORT_IN_USE')
  })

  it('a missing Java is reported as JAVA_MISSING', async () => {
    const { svc, seen, velocity } = build()
    velocity.start.mockRejectedValue(Object.assign(new Error('Java could not start: ENOENT'), { code: 'JAVA_MISSING' }))
    await expect(svc.goOnline()).rejects.toThrow()
    expect(seen.at(-1)?.diagnosis?.code).toBe('JAVA_MISSING')
  })

  it('runtime player rejections go to onRuntimeDiagnosis', async () => {
    const { svc, velocity, runtime } = build()
    await svc.goOnline()
    velocity.say('[12:00:02 INFO]: [connected player] Steve (/93.41.1.2:51234): disconnected while connecting to destination: This server requires you to connect with Velocity.')
    expect(runtime.map((d) => [d.code, d.player])).toEqual([['NEEDS_MODERN_FORWARDING', 'Steve']])
  })

  it('a tunnel offline with a code becomes that diagnosis', async () => {
    const { svc, seen, tunnel } = build()
    await svc.goOnline()
    tunnel.pushStatus({ state: 'offline', message: 'Another session took over this tunnel.', code: 'SESSION_REPLACED' })
    expect(seen.at(-1)).toMatchObject({ state: 'error', diagnosis: { code: 'SESSION_REPLACED' } })
  })

  it('a tunnel retry with a code is shown on the starting state', async () => {
    const { svc, seen, tunnel } = build()
    await svc.goOnline()
    tunnel.pushStatus({ state: 'reconnecting', message: 'The relay is full.', code: 'RELAY_FULL' })
    expect(seen.at(-1)).toMatchObject({ state: 'starting', diagnosis: { code: 'RELAY_FULL' } })
  })

  it('a Velocity crash while online is VELOCITY_CRASH', async () => {
    const { svc, seen, velocity } = build()
    await svc.goOnline()
    velocity.crash()
    expect(seen.at(-1)).toMatchObject({ state: 'error', diagnosis: { code: 'VELOCITY_CRASH' } })
  })
})

describe('reverseProxyService log flush (review fixes)', () => {
  it('flushes a pending Velocity error when Velocity crashes', async () => {
    const f = fakes()
    const runtime: Diagnosis[] = []
    const svc = createReverseProxyService({
      velocity: f.velocity, tunnel: f.tunnel, preparePlugin: async () => {}, writeFiles: () => {},
      loadConfig: async () => cfg, bindPort: 25577, onRuntimeDiagnosis: (d) => runtime.push(d)
    })
    await svc.goOnline()
    f.velocity.say('[12:00:05 ERROR]: Exception while handling plugin message x')
    f.velocity.say('java.lang.NullPointerException: y')
    f.velocity.crash()
    expect(runtime.map((d) => d.code)).toEqual(['UNKNOWN'])
  })
})

describe('reverseProxyService idle flush (minor fix)', () => {
  it('reports a Velocity error followed by silence after a short idle', async () => {
    vi.useFakeTimers()
    try {
      const f = fakes()
      const runtime: Diagnosis[] = []
      const svc = createReverseProxyService({
        velocity: f.velocity, tunnel: f.tunnel, preparePlugin: async () => {}, writeFiles: () => {},
        loadConfig: async () => cfg, bindPort: 25577, onRuntimeDiagnosis: (d) => runtime.push(d)
      })
      await svc.goOnline()
      f.velocity.say('[12:00:05 ERROR]: Exception while handling plugin message x')
      f.velocity.say('java.lang.NullPointerException: y')
      expect(runtime).toHaveLength(0)
      await vi.advanceTimersByTimeAsync(1600)
      expect(runtime.map((d) => d.code)).toEqual(['UNKNOWN'])
    } finally { vi.useRealTimers() }
  })
})
