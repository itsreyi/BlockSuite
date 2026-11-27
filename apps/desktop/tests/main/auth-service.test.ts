import { describe, it, expect, vi } from 'vitest'
import { createAuthService } from '../../src/main/auth/authService'
import type { DesktopConfig } from '../../src/main/config'
import type { ApiClient } from '../../src/main/api/client'
import type { UserDto } from '@blocksuite2/contracts'

// authService only reads config.controlPlaneUrl; the rest are just present
// to satisfy DesktopConfig's shape (no mcTarget -- that field was removed
// when the tunnel target moved to the local Velocity bind).
function fakeConfig(): DesktopConfig {
  return { controlPlaneUrl: 'http://cp', relayAddr: 'x', velocityPort: 25577 }
}

function memStore() {
  let v: { token: string; user: UserDto } | null = null
  return {
    save: vi.fn(async (s: { token: string; user: UserDto }) => { v = s }),
    load: vi.fn(async () => v),
    clear: vi.fn(async () => { v = null })
  }
}

// authService now takes the app's single ApiClient rather than building its
// own -- these tests only exercise the OAuth/session-store plumbing, so a
// stub with a resolving logout() is enough.
function fakeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    getMe: vi.fn(),
    claimWildcard: vi.fn(),
    getTunnelToken: vi.fn(),
    logout: vi.fn(async () => {}),
    ...overrides
  } as unknown as ApiClient
}

describe('auth service', () => {
  it('login stores the session and maps UserDto -> Session', async () => {
    const sessionStore = memStore()
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith('/auth/exchange')) return { ok: true, status: 200, json: async () => ({ session_token: 'a'.repeat(64), user: { id: '1', discordId: 'd', username: 'ada', avatarUrl: null } }) } as Response
      throw new Error('unexpected ' + url)
    }) as unknown as typeof fetch
    // openBrowser drives the loopback by calling the redirect straight to /callback?exchange=CODE
    const openBrowser = (startUrl: string) => {
      const redirect = new URL(startUrl).searchParams.get('redirect')!
      void fetch(`${redirect}?exchange=code-1`) // real loopback server is listening
    }
    const svc = createAuthService({ config: fakeConfig(), openBrowser, sessionStore, api: fakeApi(), fetchImpl })
    const session = await svc.login()
    expect(session).toEqual({ discordId: 'd', username: 'ada', avatarUrl: '' })
    expect(sessionStore.save).toHaveBeenCalled()
    expect(svc.token()).toBe('a'.repeat(64))
  })
  it('logout calls the shared api client and clears the store', async () => {
    const sessionStore = memStore()
    await sessionStore.save({ token: 't', user: { id: '1', discordId: 'd', username: 'a', avatarUrl: null } })
    const api = fakeApi()
    const svc = createAuthService({ config: fakeConfig(), openBrowser: () => {}, sessionStore, api })
    await svc.logout()
    expect(api.logout).toHaveBeenCalled()
    expect(sessionStore.clear).toHaveBeenCalled()
    expect(svc.token()).toBeNull()
  })
  it('invalidate clears the session locally without calling the API (no network round trip)', async () => {
    const sessionStore = memStore()
    await sessionStore.save({ token: 't', user: { id: '1', discordId: 'd', username: 'a', avatarUrl: null } })
    const fetchImpl = vi.fn(async () => { throw new Error('invalidate must not call the network') }) as unknown as typeof fetch
    const svc = createAuthService({ config: fakeConfig(), openBrowser: () => {}, sessionStore, api: fakeApi(), fetchImpl })
    // populate the in-memory `current` session the same way a running app would
    // (getSession() lazily loads it from the store), before invalidating it
    expect(await svc.getSession()).not.toBeNull()

    await svc.invalidate()

    expect(fetchImpl).not.toHaveBeenCalled()
    expect(sessionStore.clear).toHaveBeenCalled()
    expect(svc.token()).toBeNull()
    expect(await svc.getSession()).toBeNull()
  })

  it('getSession maps a stored session', async () => {
    const sessionStore = memStore()
    await sessionStore.save({ token: 't', user: { id: '1', discordId: 'd', username: 'ada', avatarUrl: 'http://x/a.png' } })
    const svc = createAuthService({ config: fakeConfig(), openBrowser: () => {}, sessionStore, api: fakeApi() })
    expect(await svc.getSession()).toEqual({ discordId: 'd', username: 'ada', avatarUrl: 'http://x/a.png' })
  })
})
