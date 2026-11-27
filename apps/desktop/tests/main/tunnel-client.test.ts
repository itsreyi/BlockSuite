import { describe, it, expect, afterEach, vi } from 'vitest'
import { startFakeRelay, startEchoTarget, closedPort } from '../support/fakeRelay'
import { createTunnelClient } from '../../src/main/tunnel/client'
import { CLOSE_CAPACITY, CLOSE_REPLACED, CLOSE_SHUTTING_DOWN, CLOSE_TOKEN_REJECTED } from '@blocksuite2/protocol'
import type { TunnelStatus } from '@blocksuite2/contracts'

let cleanups: Array<() => Promise<void>> = []
afterEach(async () => { for (const c of cleanups) await c(); cleanups = [] })

function token(value = 'my.jwt.token'): () => Promise<{ tunnelToken: string; expiresAt: string }> {
  return async () => ({ tunnelToken: value, expiresAt: new Date(Date.now() + 300000).toISOString() })
}

async function until(pred: () => boolean, label: string): Promise<void> {
  for (let i = 0; i < 200 && !pred(); i++) await new Promise((r) => setTimeout(r, 5))
  if (!pred()) throw new Error(`timed out waiting for ${label}`)
}


// fastTimers collapses named delays so a test can exercise a minutes-long
// timing rule in milliseconds, without weakening the constants themselves.
// Delays not in the map pass through untouched.
function fastTimers(map: Record<number, number>): typeof setTimeout {
  return ((fn: (...args: unknown[]) => void, ms?: number) =>
    setTimeout(fn, ms !== undefined && ms in map ? map[ms] : ms)) as typeof setTimeout
}

// trackedTimers is fastTimers plus a count of the timers still armed, so a test
// can assert that a teardown left nothing behind rather than merely that
// nothing had fired yet.
function trackedTimers(map: Record<number, number> = {}): {
  setTimeoutFn: typeof setTimeout
  clearTimeoutFn: typeof clearTimeout
  pending: () => number
} {
  const live = new Set<ReturnType<typeof setTimeout>>()
  const setTimeoutFn = ((fn: (...args: unknown[]) => void, ms?: number) => {
    const id: ReturnType<typeof setTimeout> = setTimeout((...args: unknown[]) => {
      live.delete(id)
      fn(...args)
    }, ms !== undefined && ms in map ? map[ms] : ms)
    live.add(id)
    return id
  }) as unknown as typeof setTimeout
  const clearTimeoutFn = ((id: ReturnType<typeof setTimeout>) => {
    live.delete(id)
    clearTimeout(id)
  }) as unknown as typeof clearTimeout
  return { setTimeoutFn, clearTimeoutFn, pending: () => live.size }
}

describe('tunnel client', () => {
  it('registers with the token and pipes a player to the mc target', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token() })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    expect(await relay.whenRegistered()).toBe('my.jwt.token')
    expect(client.status().state).toBe('online')
    await relay.triggerPlayer()
    expect(relay.lastEcho()).toBe('ping')
  })

  it('handles an OP_NEW_CONN signal split across two chunks', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token() })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    await relay.whenRegistered()
    await relay.triggerPlayer({ split: true })
    expect(relay.lastEcho()).toBe('ping')
  })

  it('serves two concurrent players', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token() })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    await relay.whenRegistered()
    const [a, b] = await Promise.all([relay.openPlayerConn(), relay.openPlayerConn()])
    const echoOf = async (sock: typeof a, payload: string): Promise<string> =>
      await new Promise((resolve) => {
        sock.on('data', (c: Buffer) => resolve(c.subarray(0, payload.length).toString('utf8')))
        sock.write(payload)
      })
    expect(await Promise.all([echoOf(a, 'ping'), echoOf(b, 'pong')])).toEqual(['ping', 'pong'])
  })

  it('stays online when the local mc server refuses a player connection', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const dead = await closedPort()
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: dead, getToken: token() })
    cleanups.push(async () => client.goOffline())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await client.goOnline()
    await relay.whenRegistered()
    const dataConn = await relay.openPlayerConn()
    await new Promise<void>((resolve) => dataConn.on('close', () => resolve()))
    expect(client.status().state).toBe('online')
  })

  it('reports an error when getToken fails', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({
      relayAddr: relay.addr, mcTarget: echo.addr,
      getToken: async () => { throw new Error('unauthorized') }
    })
    await expect(client.goOnline()).rejects.toThrow('unauthorized')
    expect(client.status()).toEqual({ state: 'offline', message: 'unauthorized' })
    expect(relay.registrations()).toBe(0)
  })

  it('reports a rejected registration when the relay drops the control connection', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token('bad.jwt') })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    await relay.whenRegistered()
    relay.dropControl()
    await until(() => client.status().state === 'offline', 'the client to notice the drop')
    expect(client.status().message).toMatch(/rejected the registration/i)
    expect(client.status().code).toBe('TOKEN_REJECTED')
  })

  it('reconnects when the relay drops an established control connection with no close frame', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    // Fake clock so the close handler sees an elapsed time past REGISTER_GRACE_MS
    // (2000ms in client.ts) without a real sleep, so the drop reads as an
    // established tunnel closing rather than a rejected registration.
    // random: () => 0 forces the minimum (800ms) backoff step so the retry
    // lands comfortably inside until()'s polling budget.
    let clock = 0
    const client = createTunnelClient({
      relayAddr: relay.addr, mcTarget: echo.addr, getToken: token(), now: () => clock, random: () => 0
    })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    await relay.whenRegistered()
    clock = 10_000
    relay.dropControl()
    // A network blip on an established tunnel is exactly what automatic
    // reconnection exists for: no click-to-reconnect, it comes back by itself.
    await until(() => client.status().state === 'reconnecting', 'the client to notice the drop')
    expect(client.status().message).toMatch(/lost the connection/i)
    await until(() => relay.registrations() === 2, 'the client to come back')
    expect(client.status().state).toBe('online')
  })

  it('opens a single control connection when goOnline is called twice', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token() })
    cleanups.push(async () => client.goOffline())
    await Promise.all([client.goOnline(), client.goOnline()])
    await relay.whenRegistered()
    await client.goOnline()
    expect(relay.registrations()).toBe(1)
  })

  it('goOffline closes the control connection, live players, and reports offline', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token('t') })
    await client.goOnline()
    await relay.whenRegistered()
    const dataConn = await relay.openPlayerConn()
    const closed = new Promise<void>((resolve) => dataConn.on('close', () => resolve()))
    await client.goOffline()
    await closed
    expect(client.status()).toEqual({ state: 'offline' })
  })

  it('rejects a malformed relay address', () => {
    expect(() => createTunnelClient({ relayAddr: 'no-port', mcTarget: '127.0.0.1:1', getToken: token() }))
      .toThrow(/invalid address/)
  })

  it('pings on the interval and refreshes a token close to expiry', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    let issued = 0
    // Collapses only the heartbeat's recurring interval (15s) so the second
    // tick fires on the next macrotask instead of really waiting 15s, without
    // touching the PING_INTERVAL_MS constant itself. Every other delay (in
    // particular the 45s pong deadline) is left alone -- collapsing it too
    // would make it fire before the test gets a chance to call relay.pong().
    const fastTimeoutFn = ((fn: (...args: unknown[]) => void, ms?: number) =>
      setTimeout(fn, ms === 15_000 ? 0 : ms)) as typeof setTimeout
    const client = createTunnelClient({
      relayAddr: relay.addr, mcTarget: echo.addr,
      setTimeoutFn: fastTimeoutFn,
      getToken: async () => {
        issued += 1
        // The first token is nearly expired, so the second ping must fetch a
        // new one rather than replay it.
        const ttl = issued === 1 ? 30_000 : 300_000
        return { tunnelToken: `tok-${issued}`, expiresAt: new Date(Date.now() + ttl).toISOString() }
      }
    })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    expect(await relay.whenPinged()).toBe('tok-1')
    relay.pong()
    expect(await relay.whenPinged()).toBe('tok-2')
  })

  it('stops for good when the relay says the tunnel was replaced', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token() })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    await relay.whenRegistered()
    relay.closeWith(CLOSE_REPLACED, 'Another session took over this tunnel.')
    await until(() => client.status().state === 'offline', 'the client to give up')
    expect(client.status().message).toMatch(/took over/i)
    expect(client.status().code).toBe('SESSION_REPLACED')
    // A replaced client must not fight the session that replaced it.
    await new Promise((r) => setTimeout(r, 200))
    expect(relay.registrations()).toBe(1)
  })

  it('reconnects when the relay says it is shutting down', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    // random: () => 0 forces the minimum (800ms) backoff step so the retry
    // lands comfortably inside until()'s polling budget, instead of racing
    // the ±20% jitter against it.
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token(), random: () => 0 })
    cleanups.push(async () => client.goOffline())
    const seen: TunnelStatus[] = []
    client.onStatus((s) => seen.push(s))
    await client.goOnline()
    await relay.whenRegistered()
    relay.closeWith(CLOSE_SHUTTING_DOWN, 'The relay is restarting.')
    await until(() => relay.registrations() === 2, 'the client to come back')
    expect(client.status().state).toBe('online')
    expect(seen).toContainEqual(expect.objectContaining({ state: 'reconnecting', code: 'RELAY_RESTARTING' }))
  })

  it('marks a capacity close as RELAY_FULL while it retries', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token(), random: () => 0 })
    cleanups.push(async () => client.goOffline())
    const seen: TunnelStatus[] = []
    client.onStatus((s) => seen.push(s))
    await client.goOnline()
    await relay.whenRegistered()
    relay.closeWith(CLOSE_CAPACITY, 'The relay is full.')
    await until(() => seen.some((s) => s.state === 'reconnecting'), 'the client to start retrying')
    expect(seen).toContainEqual(expect.objectContaining({ state: 'reconnecting', code: 'RELAY_FULL' }))
  })

  it('reports RELAY_UNREACHABLE when nothing listens at the relay address', async () => {
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: await closedPort(), mcTarget: echo.addr, getToken: token() })
    await expect(client.goOnline()).rejects.toThrow()
    expect(client.status()).toMatchObject({ state: 'offline', code: 'RELAY_UNREACHABLE' })
  })

  it('reconnects on a close reason it does not recognise', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    const client = createTunnelClient({ relayAddr: relay.addr, mcTarget: echo.addr, getToken: token(), random: () => 0 })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    await relay.whenRegistered()
    // A relay newer than this client may send a reason code this client has
    // never seen. Only CLOSE_REPLACED/CLOSE_TOKEN_REJECTED are fatal, so an
    // unrecognised one (99 is not a real reason code) must not strand it.
    relay.closeWith(99, 'a reason from the future')
    await until(() => relay.registrations() === 2, 'the client to come back')
    expect(client.status().state).toBe('online')
  })

  it('goOffline cancels a scheduled reconnect', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    // The reconnect this test must NOT see is scheduled 800ms out (the first
    // backoff step, with random: () => 0 pinning the jitter). Collapsing that
    // one delay to 20ms is what makes the wait below discriminate: at 500ms of
    // real time the rogue retry had simply not fired yet, so the test passed
    // even with the cancellation deleted. The pending-timer assertion catches
    // the other half -- a timer left armed is a reconnect that has not been
    // cancelled, only not fired yet.
    const timers = trackedTimers({ 800: 20 })
    const client = createTunnelClient({
      relayAddr: relay.addr, mcTarget: echo.addr, getToken: token(), random: () => 0,
      setTimeoutFn: timers.setTimeoutFn, clearTimeoutFn: timers.clearTimeoutFn
    })
    await client.goOnline()
    await relay.whenRegistered()
    relay.closeWith(CLOSE_SHUTTING_DOWN, 'The relay is restarting.')
    await until(() => client.status().state === 'reconnecting', 'the client to schedule a retry')
    await client.goOffline()
    // The user stopped the tunnel: it must not turn itself back on, and it
    // must not still be holding the timer that would.
    expect(timers.pending()).toBe(0)
    await new Promise((r) => setTimeout(r, 200))
    expect(client.status().state).toBe('offline')
    expect(relay.registrations()).toBe(1)
  })

  it('reconnects when the relay stops answering pings', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    // Collapse the two delays that make this scenario take a minute of real
    // time: the 15s ping interval and the 60s pong deadline. The ratio between
    // them is preserved (many pings inside one deadline), which is the whole
    // point -- the deadline has to measure silence since the FIRST unanswered
    // ping, or a client pinging every 15s re-arms a 60s timer forever and never
    // notices a relay that has gone quiet. This is the lid-closed /
    // wifi-dropped case: no FIN arrives, so write() keeps succeeding.
    const fast = fastTimers({ 15_000: 5, 60_000: 60 })
    const client = createTunnelClient({
      relayAddr: relay.addr, mcTarget: echo.addr, getToken: token(),
      setTimeoutFn: fast, random: () => 0
    })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    // The fake relay only pongs when a test tells it to; this one never does.
    expect(await relay.whenPinged()).toBe('my.jwt.token')
    await until(() => client.status().state === 'reconnecting', 'the client to give up on a silent relay')
    expect(client.status().message).toMatch(/lost contact/i)
  })

  it('keeps a healthy tunnel up when a token refresh fails', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    let issued = 0
    const client = createTunnelClient({
      relayAddr: relay.addr, mcTarget: echo.addr, setTimeoutFn: fastTimers({ 15_000: 5 }),
      getToken: async () => {
        issued += 1
        if (issued > 1) throw new Error('control plane unreachable')
        // Inside the 60s refresh window, so every later tick tries to refresh
        // and fails -- while the token in hand is still good for 30s.
        return { tunnelToken: 'tok-1', expiresAt: new Date(Date.now() + 30_000).toISOString() }
      }
    })
    cleanups.push(async () => client.goOffline())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await client.goOnline()
    expect(await relay.whenPinged()).toBe('tok-1')
    await until(() => issued > 1, 'the client to attempt a refresh')
    // Tokens are minted together, so a fleet expires together: if one failed
    // refresh tore the connection down, a bad minute at the control plane would
    // drop every tunnel against a perfectly healthy relay.
    expect(client.status().state).toBe('online')
    expect(await relay.whenPinged()).toBe('tok-1')
  })

  it('does not reuse a token the relay rejected', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    let issued = 0
    const client = createTunnelClient({
      relayAddr: relay.addr, mcTarget: echo.addr,
      getToken: async () => {
        issued += 1
        return { tunnelToken: `tok-${issued}`, expiresAt: new Date(Date.now() + 300_000).toISOString() }
      }
    })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    await relay.whenRegistered()
    relay.closeWith(CLOSE_TOKEN_REJECTED, 'Your session is no longer valid. Sign in again.')
    await until(() => client.status().state === 'offline', 'the client to give up')
    expect(client.status().code).toBe('TOKEN_REJECTED')
    // Reusing a still-unexpired token is right for a reconnect and wrong here:
    // the relay has said this exact token does not verify, and its remaining
    // lifetime says nothing about whether it ever will again.
    await client.goOnline()
    await until(() => relay.registrations() === 2, 'the client to register again')
    expect(relay.registeredToken()).toBe('tok-2')
  })

  it('reconnects on the token it already holds when the control plane is unreachable', async () => {
    const relay = await startFakeRelay(); cleanups.push(relay.close)
    const echo = await startEchoTarget(); cleanups.push(echo.close)
    let issued = 0
    const client = createTunnelClient({
      relayAddr: relay.addr, mcTarget: echo.addr, random: () => 0,
      setTimeoutFn: fastTimers({ 800: 20 }),
      getToken: async () => {
        issued += 1
        if (issued > 1) throw new Error('control plane unreachable')
        return { tunnelToken: 'tok-1', expiresAt: new Date(Date.now() + 300_000).toISOString() }
      }
    })
    cleanups.push(async () => client.goOffline())
    await client.goOnline()
    await relay.whenRegistered()
    // A joint deploy restarts relay and control plane together: the client is
    // told to come back at exactly the moment no token can be minted for it.
    relay.closeWith(CLOSE_SHUTTING_DOWN, 'The relay is restarting.')
    await until(() => relay.registrations() === 2, 'the client to come back on the token it already had')
    expect(client.status().state).toBe('online')
    expect(issued).toBe(1)
  })
})
