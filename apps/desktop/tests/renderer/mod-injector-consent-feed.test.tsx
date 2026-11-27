import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import { ModInjectorSection } from '../../src/renderer/src/components/ModInjectorSection'
import { ToastProvider } from '../../src/renderer/src/ui/toast'
import { LogsPanel } from '../../src/renderer/src/capture/LogsPanel'
import { captureReducer, emptyFeed } from '../../src/renderer/src/capture/model'
import { skinUrlFromTextures } from '../../src/renderer/src/capture/skin'

let liveCb: ((e: CaptureEventDto) => void) | null = null
let settings: Record<string, unknown> = { requireConsent: true, consentDisclaimerAck: false }
let viewPolicy: { captureCommands: 'all' | 'selected' | 'all_with_focus'; selectedCommands: string[] } = { captureCommands: 'all', selectedCommands: [] }
const modinject = {
  inject: vi.fn(),
  inspectCarrier: vi.fn(async () => ({ autoVersion: '1.21.11', availableVersions: ['1.21.11'] })),
  onEvent: vi.fn((cb: (e: CaptureEventDto) => void) => { liveCb = cb; return () => {} }),
  getHistory: vi.fn(async () => [] as CaptureEventDto[]),
  getPresence: vi.fn(async () => []),
  getClient: vi.fn(async () => null),
  command: vi.fn(async () => ({ commandId: 'c', delivered: 0 })),
  clear: vi.fn(async () => {}),
  getViewPolicy: vi.fn(async () => viewPolicy),
  saveViewPolicy: vi.fn(async (p: typeof viewPolicy) => { viewPolicy = p }),
  getSettings: vi.fn(async () => settings),
  saveSettings: vi.fn(async (s: Record<string, unknown>) => { settings = s }),
  listTokens: vi.fn(async () => []),
  getInjectLog: vi.fn(async () => ({ records: {}, hidden: [] })),
  chooseCarrier: vi.fn(async () => '/in/cool.jar'),
  chooseOutput: vi.fn(async () => '/out/cool.jar')
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).window.api = { modinject, app: { getLogs: vi.fn(async () => []), onLog: vi.fn(() => () => {}) } }

function ev(over: Partial<CaptureEventDto>): CaptureEventDto {
  return {
    type: 'player_connect', playerUuid: 'u1', username: 'Steve', playerIp: '1.2.3.4', skin: null,
    occurredAt: '2026-10-14T10:00:00.000Z', message: null, command: null, focused: false, ...over
  } as CaptureEventDto
}

async function pickCarrier(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Choose mod' }))
  await waitFor(() => expect(modinject.inspectCarrier).toHaveBeenCalled())
}
const openCustomize = (): void => { fireEvent.click(screen.getByRole('button', { name: 'Customize' })) }

beforeEach(() => {
  vi.clearAllMocks()
  liveCb = null
  settings = { requireConsent: true, consentDisclaimerAck: false }
  viewPolicy = { captureCommands: 'all', selectedCommands: [] }
  modinject.inject.mockResolvedValue({ outPath: '/out/cool.jar', tokenId: 't', payloadVersion: '1.21.11', carrierName: 'Cool', iconDataUri: null })
})

describe('ModInjectorSection consent (Customize → Capture)', () => {
  it('defaults ON and passes requireConsent:true at inject', async () => {
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await pickCarrier()
    fireEvent.click(screen.getByRole('button', { name: /^Inject$/ }))
    await waitFor(() => expect(modinject.inject).toHaveBeenCalled())
    expect(modinject.inject).toHaveBeenCalledWith(expect.objectContaining({ requireConsent: true }))
  })

  it('turning consent OFF opens the disclaimer modal; Decline keeps it on, Accept then injects requireConsent:false', async () => {
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    openCustomize()
    const consent = await screen.findByLabelText(/Show in-game consent screen/)

    // Turning it off opens the overlay disclaimer; Decline closes it, consent stays ON.
    fireEvent.click(consent)
    const text = document.body.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    expect(text).toContain('recorded without being asked first')
    expect(text).toContain('You, not Block Suite, are responsible')
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }))
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()

    // Turn off again and Accept -> consent off, then Save persists it.
    fireEvent.click(consent)
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(modinject.saveSettings).toHaveBeenCalledWith(expect.objectContaining({ requireConsent: false, consentDisclaimerAck: true })))

    await pickCarrier()
    fireEvent.click(screen.getByRole('button', { name: /^Inject$/ }))
    await waitFor(() => expect(modinject.inject).toHaveBeenCalled())
    expect(modinject.inject).toHaveBeenCalledWith(expect.objectContaining({ requireConsent: false }))
  })
})

describe('ModInjectorSection feed', () => {
  it('shows a player online as soon as a live connect event arrives', async () => {
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await waitFor(() => expect(liveCb).not.toBeNull())
    act(() => { liveCb!(ev({})) })
    expect(await screen.findAllByText('Steve')).not.toHaveLength(0)
    expect(screen.getByText('Steve joined')).toBeInTheDocument()
  })

  it('does not rebuild the feed subscription when the stored policy equals the default', async () => {
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await waitFor(() => expect(modinject.getViewPolicy).toHaveBeenCalled())
    await act(async () => { await Promise.resolve() })
    expect(modinject.onEvent).toHaveBeenCalledTimes(1)
    expect(modinject.getHistory).toHaveBeenCalledTimes(1)
  })
})

describe('ModInjectorSection render-time view filter', () => {
  it('saving the filter after Clear does not refetch history or resurrect cleared events', async () => {
    modinject.getHistory.mockResolvedValueOnce([ev({ type: 'chat', message: 'old' })])
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    expect(await screen.findByText('Steve: old')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear logs' }))
    expect(screen.queryByText('Steve: old')).toBeNull()
    openCustomize()
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(modinject.saveViewPolicy).toHaveBeenCalled())
    await act(async () => { await Promise.resolve() })
    expect(modinject.getHistory).toHaveBeenCalledTimes(1)
    expect(modinject.onEvent).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Steve: old')).toBeNull()
  })

  it('changing the command filter in Customize re-filters held events without a refetch', async () => {
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await waitFor(() => expect(liveCb).not.toBeNull())
    act(() => { liveCb!(ev({ type: 'command', command: '/ban x' })) })
    expect(await screen.findByText('Steve: /ban x')).toBeInTheDocument()

    openCustomize()
    fireEvent.click(await screen.findByLabelText('Show only selected commands'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByText('Steve: /ban x')).toBeNull())

    openCustomize()
    fireEvent.click(await screen.findByLabelText('Show all commands'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByText('Steve: /ban x')).toBeInTheDocument())

    expect(modinject.getHistory).toHaveBeenCalledTimes(1)
    expect(modinject.onEvent).toHaveBeenCalledTimes(1)
  })

  it('renders a player whose skin is an http(s) URL and loads that exact URL', async () => {
    const url = 'http://textures.minecraft.net/texture/abc'
    expect(skinUrlFromTextures(url)).toBe(url)
    const loaded: string[] = []
    const RealImage = globalThis.Image
    class SpyImage {
      crossOrigin = ''
      onload: (() => void) | null = null
      set src(v: string) { loaded.push(v) }
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(globalThis as any).Image = SpyImage
    try {
      render(<ToastProvider><ModInjectorSection /></ToastProvider>)
      await waitFor(() => expect(liveCb).not.toBeNull())
      act(() => { liveCb!(ev({ skin: url })) })
      expect(await screen.findAllByText('Steve')).not.toHaveLength(0)
      await waitFor(() => expect(loaded).toContain(url))
    } finally {
      globalThis.Image = RealImage
    }
  })

  it('a narrow filter still shows matching events from a larger held window', async () => {
    const history: CaptureEventDto[] = []
    for (let i = 0; i < 400; i++) history.push(ev({ type: 'chat', message: `c${i}` }))
    history.push(ev({ type: 'command', command: '/ban early' }))
    for (let i = 0; i < 599; i++) history.push(ev({ type: 'chat', message: `d${i}` }))
    modinject.getHistory.mockResolvedValueOnce(history)
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await screen.findByText('Steve: d598')
    expect(screen.getByText('Steve: /ban early')).toBeInTheDocument()
  })
})

describe('log parity with Reverse Proxy', () => {
  it('renders the same labels and text from the same events via the shared LogsPanel', () => {
    const events = [ev({}), ev({ type: 'chat', message: 'hi' }), ev({ type: 'command', command: '/ban x' }),
      ev({ type: 'command', command: '/kick y', focused: true }), ev({ type: 'player_disconnect' })]
    let state = emptyFeed
    for (const e of events) state = captureReducer(state, e)
    const feed = { players: [], selected: null, select: () => {}, clear: () => {}, loading: false, events: state.events }
    render(<LogsPanel feed={feed} />)
    expect(screen.getByText('connect')).toBeInTheDocument()
    expect(screen.getByText('Steve joined')).toBeInTheDocument()
    expect(screen.getByText('Steve: hi')).toBeInTheDocument()
    expect(screen.getByText('watched')).toBeInTheDocument()
    expect(screen.getByText('Steve left')).toBeInTheDocument()
  })
})
