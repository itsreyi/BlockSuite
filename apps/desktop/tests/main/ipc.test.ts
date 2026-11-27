import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ApiClient } from '../../src/main/api/client'

type Handler = (...args: unknown[]) => unknown

const handlers = new Map<string, Handler>()
const sent: Array<{ channel: string; args: unknown[] }> = []
const fakeWindow = { webContents: { send: (channel: string, ...args: unknown[]): void => { sent.push({ channel, args }) } } }

// Backs reverseProxy:getConfig/saveConfig (via services/reverseProxyConfig),
// which persists through `fs` and encrypts the secret through
// `safeStorage` — both are mocked here the same way as
// tests/main/reverse-proxy-config.test.ts so the round-trip test below can
// exercise the real save/load functions without touching disk.
const fileStore = new Map<string, string>()
let clipboardText = ''

vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, fn: Handler): void => { handlers.set(channel, fn) } },
  app: { getVersion: (): string => '0.1.0', getPath: (): string => '.' },
  clipboard: { writeText: (t: string): void => { clipboardText = t } },
  BrowserWindow: { getAllWindows: (): Array<typeof fakeWindow> => [fakeWindow] },
  safeStorage: {
    isEncryptionAvailable: (): boolean => true,
    encryptString: (s: string): Buffer => Buffer.from(Buffer.from(s, 'utf8').toString('base64'), 'utf8'),
    decryptString: (b: Buffer): string => Buffer.from(b.toString('utf8'), 'base64').toString('utf8')
  }
}))
vi.mock('fs', () => {
  const fsMock = {
    existsSync: (k: string): boolean => fileStore.has(k),
    readFileSync: (k: string): Buffer => Buffer.from(fileStore.get(k)!),
    writeFileSync: (k: string, v: Buffer | string): void => { fileStore.set(k, v.toString()) },
    rmSync: (k: string): void => { fileStore.delete(k) }
  }
  return { ...fsMock, default: fsMock }
})
vi.mock('../../src/main/mcping/serverListPing', () => ({
  pingDestination: vi.fn(async (host: string, port: number) => ({
    reachable: true, latencyMs: 5, motd: `${host}:${port}`,
    playersOnline: 0, playersMax: 0, favicon: null, version: null, error: null
  }))
}))

import { registerIpc } from '../../src/main/ipc'
import { ApiError } from '../../src/main/api/client'
import type { createAuthService } from '../../src/main/auth/authService'
import type { createReverseProxyService } from '../../src/main/reverseProxy/service'
import type { createArtifactService } from '../../src/main/services/artifactService'

function fakeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    getMe: vi.fn(),
    claimWildcard: vi.fn(),
    getTunnelToken: vi.fn(),
    logout: vi.fn(),
    ...overrides
  } as unknown as ApiClient
}

function fakeAuthService(
  overrides: Partial<{ logout: () => Promise<void>; invalidate: () => Promise<void> }> = {}
): ReturnType<typeof createAuthService> {
  return {
    login: vi.fn(),
    logout: vi.fn(async () => {}),
    invalidate: vi.fn(async () => {}),
    getSession: vi.fn(),
    token: vi.fn(),
    ...overrides
  } as unknown as ReturnType<typeof createAuthService>
}

function fakeReverseProxyService(
  overrides: Partial<{ goOffline: () => Promise<void>; goOnline: () => Promise<void> }> = {}
): ReturnType<typeof createReverseProxyService> {
  return {
    goOnline: vi.fn(async () => {}),
    goOffline: vi.fn(async () => {}),
    status: vi.fn(),
    onStatus: vi.fn(() => () => {}),
    ...overrides
  } as unknown as ReturnType<typeof createReverseProxyService>
}

function fakeArtifactService(
  overrides: Partial<{ ensureArtifacts: (ids: string[]) => Promise<void>; pathFor: (id: string) => string | null }> = {}
): ReturnType<typeof createArtifactService> {
  return {
    ensureArtifacts: vi.fn(async () => {}),
    pathFor: vi.fn(() => null),
    ...overrides
  } as unknown as ReturnType<typeof createArtifactService>
}

function fakeCaptureStream(
  overrides: Partial<{ start: () => void; stop: () => void }> = {}
): { start: () => void; stop: () => void } {
  return {
    start: vi.fn(),
    stop: vi.fn(),
    ...overrides
  }
}

function fakeCaptureStore(): { all: () => never[]; clear: () => void; clearPlayer: (uuid: string) => void } {
  return { all: vi.fn(() => []), clear: vi.fn(), clearPlayer: vi.fn() }
}

function fakeAppLog(): { all: () => never[] } {
  return { all: vi.fn(() => []) }
}

describe('registerIpc', () => {
  beforeEach(() => { handlers.clear(); sent.length = 0; fileStore.clear() })

  it('auth:logout takes the reverse proxy offline, then logs out', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    const captureStream = fakeCaptureStream()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream, modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await handlers.get('auth:logout')!()

    expect(reverseProxyService.goOffline).toHaveBeenCalled()
    expect(authService.logout).toHaveBeenCalled()
    expect(captureStream.stop).toHaveBeenCalled()
  })

  it('capture:start delegates to the capture stream', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    const captureStream = fakeCaptureStream()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream, modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await handlers.get('capture:start')!()
    expect(captureStream.start).toHaveBeenCalled()
  })

  it('capture:stop delegates to the capture stream', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    const captureStream = fakeCaptureStream()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream, modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await handlers.get('capture:stop')!()
    expect(captureStream.stop).toHaveBeenCalled()
  })

  it('auth:logout still logs out when goOffline throws', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService({ goOffline: vi.fn(async () => { throw new Error('relay unreachable') }) })
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await expect(handlers.get('auth:logout')!()).resolves.toBeUndefined()
    expect(authService.logout).toHaveBeenCalled()
  })

  it('me:get on a 401 clears the session locally (not via the API), takes the reverse proxy offline, and notifies every window', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    const api = fakeApi({ getMe: vi.fn(async () => { throw new ApiError(401, 'unauthorized', 'Session expired.') }) })
    const captureStream = fakeCaptureStream()
    registerIpc({ authService, api, reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream, modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await expect(handlers.get('me:get')!()).rejects.toThrow('Session expired.')

    expect(reverseProxyService.goOffline).toHaveBeenCalled()
    expect(authService.invalidate).toHaveBeenCalled()
    // Must not spend the already-rejected token on a second network call.
    expect(authService.logout).not.toHaveBeenCalled()
    expect(api.logout).not.toHaveBeenCalled()
    expect(sent).toContainEqual({ channel: 'auth:invalidated', args: [] })
    expect(captureStream.stop).toHaveBeenCalled()
  })

  it('wildcard:claim on a 401 also invalidates the session', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    const api = fakeApi({ claimWildcard: vi.fn(async () => { throw new ApiError(401, 'unauthorized', 'Session expired.') }) })
    registerIpc({ authService, api, reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await expect(handlers.get('wildcard:claim')!(null, 'pati')).rejects.toThrow('Session expired.')
    expect(reverseProxyService.goOffline).toHaveBeenCalled()
    expect(authService.invalidate).toHaveBeenCalled()
    expect(authService.logout).not.toHaveBeenCalled()
    expect(sent).toContainEqual({ channel: 'auth:invalidated', args: [] })
  })

  it('reverseProxy:goOnline on a 401 (e.g. an expired token fetch) also invalidates the session', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService({
      goOnline: vi.fn(async () => { throw new ApiError(401, 'unauthorized', 'Session expired.') })
    })
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await expect(handlers.get('reverseProxy:goOnline')!()).rejects.toThrow('Session expired.')
    expect(reverseProxyService.goOffline).toHaveBeenCalled()
    expect(authService.invalidate).toHaveBeenCalled()
    expect(authService.logout).not.toHaveBeenCalled()
    expect(sent).toContainEqual({ channel: 'auth:invalidated', args: [] })
  })

  it('a non-401 ApiError (e.g. a 409 taken label) rejects with a plain, serializable Error carrying only the message', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    const api = fakeApi({
      claimWildcard: vi.fn(async () => { throw new ApiError(409, 'label_taken', 'That name is already taken.') })
    })
    registerIpc({ authService, api, reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    let caught: unknown
    try {
      await handlers.get('wildcard:claim')!(null, 'taken')
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(Error)
    expect(caught).not.toBeInstanceOf(ApiError)
    expect((caught as Error).message).toBe('That name is already taken.')
    // a 409 is not a session problem: neither invalidate/logout nor goOffline nor the event fire
    expect(authService.invalidate).not.toHaveBeenCalled()
    expect(authService.logout).not.toHaveBeenCalled()
    expect(reverseProxyService.goOffline).not.toHaveBeenCalled()
    expect(sent).toHaveLength(0)
  })

  it('reverseProxy:goOnline delegates to the service', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await handlers.get('reverseProxy:goOnline')!()
    expect(reverseProxyService.goOnline).toHaveBeenCalled()
  })

  it('reverseProxy:goOffline delegates to the service', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await handlers.get('reverseProxy:goOffline')!()
    expect(reverseProxyService.goOffline).toHaveBeenCalled()
  })

  it('reverseProxy:status delegates to the service', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    ;(reverseProxyService.status as ReturnType<typeof vi.fn>).mockReturnValue({ state: 'online' })
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    expect(await handlers.get('reverseProxy:status')!()).toEqual({ state: 'online' })
    expect(reverseProxyService.status).toHaveBeenCalled()
  })

  it('reverseProxy:saveConfig persists then is loadable via getConfig', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    const cfg = { destinationHost: 'h', destinationPort: 25565, forwardingMode: 'none' as const, forwardingSecret: null }
    await handlers.get('reverseProxy:saveConfig')!({}, cfg)
    await expect(handlers.get('reverseProxy:getConfig')!()).resolves.toEqual(cfg)
  })

  it('reverseProxy:getConfig returns null when nothing was ever saved', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await expect(handlers.get('reverseProxy:getConfig')!()).resolves.toBeNull()
  })

  it('logout takes the reverse proxy offline first', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await handlers.get('auth:logout')!()
    expect(reverseProxyService.goOffline).toHaveBeenCalled()
  })

  it('no tunnel:* handlers remain', () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    expect(Object.keys(Object.fromEntries(handlers)).some((k) => k.startsWith('tunnel:'))).toBe(false)
  })

  it('artifacts:ensure delegates to the artifact service for the velocity and plugin artifacts', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    const artifactService = fakeArtifactService()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService, captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })

    await handlers.get('artifacts:ensure')!()
    expect(artifactService.ensureArtifacts).toHaveBeenCalledWith(['velocity', 'plugin'])
  })

  it('reverseProxy:pingDestination forwards host and port to the ping client', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    const captureStream = fakeCaptureStream()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream, modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })
    const res = await handlers.get('reverseProxy:pingDestination')!(null, 'mc.example.net', 25565)
    expect(res).toMatchObject({ reachable: true, motd: 'mc.example.net:25565' })
  })

  it('capture:saveConfig then capture:getConfig round-trips the policy', async () => {
    const authService = fakeAuthService()
    const reverseProxyService = fakeReverseProxyService()
    const captureStream = fakeCaptureStream()
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream, modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog() })
    await handlers.get('capture:saveConfig')!(null, { captureCommands: 'selected', selectedCommands: ['ban'] })
    expect(await handlers.get('capture:getConfig')!()).toEqual({ captureCommands: 'selected', selectedCommands: ['ban'] })
  })

  it('diagnose:run reports a missing configuration and diagnose:copyReport fills the clipboard', async () => {
    const { registerIpc } = await import('../../src/main/ipc/index')
    const authService = { logout: vi.fn(), invalidate: vi.fn() } as never
    const reverseProxyService = { goOffline: vi.fn(async () => {}) } as never
    const diagnoseDeps = { lookup: vi.fn(), ping: vi.fn(), probe: vi.fn(), localChecks: vi.fn(async () => []) }
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog(), diagnoseDeps, velocityTail: () => ['[12:00:00 INFO]: Done (1s)!'], componentVersions: async () => ({ velocity: '3.4.0', java: 'openjdk 21' }) })
    const r = await handlers.get('diagnose:run')!() as { verdict: string; steps: { diagnoses: { code: string }[] }[] }
    expect(r.verdict).toBe('error')
    expect(r.steps[0]!.diagnoses[0]!.code).toBe('DEST_NOT_CONFIGURED')
    expect(diagnoseDeps.lookup).not.toHaveBeenCalled()
    await handlers.get('diagnose:copyReport')!(null, null)
    expect(clipboardText).toContain('Block Suite 0.1.0')
    expect(clipboardText).toContain('Done (1s)!')
    expect(clipboardText).toContain('velocity 3.4.0')
    expect(clipboardText).toContain('java openjdk 21')
  })
})

describe('diagnose:run uses the destination on screen', () => {
  it('diagnoses the passed destination, not the saved one', async () => {
    const { registerIpc } = await import('../../src/main/ipc/index')
    const authService = { logout: vi.fn(), invalidate: vi.fn() } as never
    const reverseProxyService = { goOffline: vi.fn(async () => {}) } as never
    const okPing = { reachable: true, latencyMs: 5, motd: '', motdRuns: [], playersOnline: 0, playersMax: 1, favicon: null, version: '1.21', error: null, errorKind: null, protocol: 767, modded: false }
    const diagnoseDeps = {
      lookup: vi.fn(async () => {}),
      ping: vi.fn(async () => okPing),
      probe: vi.fn(async () => ({ kind: 'online-mode' as const })),
      localChecks: vi.fn(async () => [])
    }
    registerIpc({ authService, api: fakeApi(), reverseProxyService, controlPlaneUrl: 'http://cp', injectorService: {} as never, artifactService: fakeArtifactService(), captureStream: fakeCaptureStream(), modinjectStream: fakeCaptureStream(), captureStore: fakeCaptureStore(), appLog: fakeAppLog(), diagnoseDeps })
    // nothing saved yet, but the form says mc.hypixel.net
    const r = await handlers.get('diagnose:run')!(null, { destinationHost: 'mc.hypixel.net', destinationPort: 25565 }) as { verdict: string }
    expect(diagnoseDeps.lookup).toHaveBeenCalledWith('mc.hypixel.net')
    expect(diagnoseDeps.probe).toHaveBeenCalledWith('mc.hypixel.net', 25565, 767)
    expect(r.verdict).toBe('error')
  })
})
