import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import { AppShell } from '../../src/renderer/src/components/AppShell'
import type { Session } from '../../src/shared/types'
import { ThemeProvider } from '../../src/renderer/src/ui/theme'

const session: Session = { discordId: '1', username: 'MockUser', avatarUrl: 'x' }
let emit: (e: CaptureEventDto) => void
let pushStatus: (s: { state: string; message?: string }) => void = () => {}

beforeEach(() => {
  emit = () => {}
  pushStatus = () => {}
  ;(globalThis as any).window.api = {
    diagnose: { run: vi.fn(async () => ({ verdict: 'ok', steps: [] })), copyReport: vi.fn(async () => {}), onEvent: vi.fn(() => () => {}) },
    capture: {
      getHistory: vi.fn().mockResolvedValue([]), clearHistory: vi.fn().mockResolvedValue(undefined),
      onEvent: vi.fn((cb: (e: CaptureEventDto) => void) => { emit = cb; return () => {} }),
      geolocate: vi.fn().mockResolvedValue(null),
      getConfig: vi.fn().mockResolvedValue({ captureCommands: 'all', selectedCommands: [] }),
      saveConfig: vi.fn()
    },
    app: { getLogs: vi.fn().mockResolvedValue([]), onLog: vi.fn(() => () => {}) },
    me: { get: vi.fn().mockResolvedValue({ user: { id: '1', discordId: '1', username: 'MockUser', avatarUrl: 'x' }, wildcard: { id: '1', label: 'pati' } }) },
    wildcard: { claim: vi.fn() },
    reverseProxy: {
      getConfig: vi.fn().mockResolvedValue(null), saveConfig: vi.fn(async () => {}),
      goOnline: vi.fn(async () => {}), goOffline: vi.fn(async () => {}),
      status: vi.fn().mockResolvedValue({ state: 'offline' }),
      onStatus: vi.fn((cb: (s: { state: string; message?: string }) => void) => { pushStatus = cb; return () => {} }),
      // AppShell mounts ReverseProxySection → DestinationStatusPanel, which fires a
      // ~600ms pingDestination timer; stub it so the real (undefined) call never
      // runs and leaks a rejection after the test ends.
      pingDestination: vi.fn().mockResolvedValue({ reachable: false, error: null })
    }
  }
})

function ev(over: Partial<CaptureEventDto> & Pick<CaptureEventDto, 'type' | 'playerUuid'>): CaptureEventDto {
  return { username: 'Steve', playerIp: null, skin: null, message: null, command: null, focused: null, occurredAt: 't1', module: 'reverse-proxy', serverHost: null, sessionMillis: null, locationKind: null, worldName: null, ...over }
}

describe('AppShell', () => {
  it('renders the reverse proxy page with the live feed by default', async () => {
    render(<ThemeProvider><AppShell session={session} onLogout={vi.fn()} /></ThemeProvider>)
    expect(await screen.findByText(/no player yet/i)).toBeTruthy()
    act(() => { emit(ev({ type: 'player_connect', playerUuid: 'u1', username: 'Alice' })) })
    expect(screen.getByText('Alice')).toBeTruthy()
  })
  it('logs out from the profile menu', async () => {
    const onLogout = vi.fn()
    render(<ThemeProvider><AppShell session={session} onLogout={onLogout} /></ThemeProvider>)
    await screen.findByText(/no player yet/i)
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /logout/i }))
    expect(onLogout).toHaveBeenCalled()
  })
  it('shows an error toast when the tunnel status goes to error', async () => {
    render(<ThemeProvider><AppShell session={session} onLogout={vi.fn()} /></ThemeProvider>)
    await screen.findByText(/no player yet/i)
    act(() => { pushStatus({ state: 'error', message: 'Connection Lost' }) })
    expect(await screen.findByText('Tunnel error')).toBeTruthy()
    expect(screen.getByText('Connection Lost')).toBeTruthy()
  })
  it('shows a success toast when the tunnel comes online', async () => {
    render(<ThemeProvider><AppShell session={session} onLogout={vi.fn()} /></ThemeProvider>)
    await screen.findByText(/no player yet/i)
    act(() => { pushStatus({ state: 'online' }) })
    expect(await screen.findByText('Tunnel online')).toBeTruthy()
  })
  it('shows only the wildcard claim card when the account has no wildcard', async () => {
    ;(globalThis as any).window.api.me.get = vi.fn().mockResolvedValue({
      user: { id: '1', discordId: '1', username: 'MockUser', avatarUrl: 'x' },
      wildcard: null
    })
    render(<ThemeProvider><AppShell session={session} onLogout={vi.fn()} /></ThemeProvider>)
    expect(await screen.findByRole('button', { name: /claim/i })).toBeTruthy()
    // no app chrome: the account menu / live feed must not render
    expect(screen.queryByRole('button', { name: /account menu/i })).toBeNull()
  })
  it('toasts on a failed logout', async () => {
    const onLogout = vi.fn().mockRejectedValue(new Error('nope'))
    render(<ThemeProvider><AppShell session={session} onLogout={onLogout} /></ThemeProvider>)
    await screen.findByText(/no player yet/i)
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /logout/i }))
    expect(await screen.findByText('Logout failed')).toBeTruthy()
  })
})

describe('AppShell bug toast (minor fix)', () => {
  it('an unexpected error toast shows the raw message', async () => {
    const { diagnosis } = await import('../../src/shared/diagnostics')
    render(<ThemeProvider><AppShell session={session} onLogout={vi.fn()} /></ThemeProvider>)
    await screen.findByText(/no player yet/i)
    act(() => { pushStatus({ state: 'error', message: 'weird thing happened', diagnosis: diagnosis('UNKNOWN', { detail: 'weird thing happened' }) } as never) })
    expect(await screen.findByText('Unexpected error')).toBeTruthy()
    expect(screen.getAllByText('weird thing happened').length).toBeGreaterThan(0)
  })
})
