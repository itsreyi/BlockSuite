import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { ReverseProxySection } from '../../src/renderer/src/components/ReverseProxySection'
import { ToastProvider } from '../../src/renderer/src/ui/toast'
import { diagnosis } from '../../src/shared/diagnostics'

const api = {
  me: { get: vi.fn() },
  wildcard: { claim: vi.fn() },
  reverseProxy: {
    getConfig: vi.fn(),
    saveConfig: vi.fn(async () => {}),
    goOnline: vi.fn(async () => {}),
    goOffline: vi.fn(async () => {}),
    status: vi.fn(async () => ({ state: 'offline' })),
    onStatus: vi.fn(() => () => {}),
    pingDestination: vi.fn().mockResolvedValue({
      reachable: false, latencyMs: null, motd: null, playersOnline: null,
      playersMax: null, favicon: null, version: null, error: 'x'
    }),
    chooseIcon: vi.fn()
  },
  capture: {
    getConfig: vi.fn().mockResolvedValue({ captureCommands: 'all', selectedCommands: [] }),
    saveConfig: vi.fn(async () => {})
  },
  diagnose: {
    run: vi.fn(async () => ({ verdict: 'ok', steps: [] })),
    copyReport: vi.fn(async () => {}),
    onEvent: vi.fn(() => () => {})
  }
}
// @ts-expect-error test shim
globalThis.window.api = api

function renderSection(): ReturnType<typeof render> {
  return render(
    <ToastProvider>
      <ReverseProxySection />
    </ToastProvider>
  )
}

describe('ReverseProxySection', () => {
  beforeEach(() => { vi.clearAllMocks(); api.reverseProxy.status.mockResolvedValue({ state: 'offline' }); api.diagnose.run.mockResolvedValue({ verdict: 'ok', steps: [] }) })

  it('prompts to claim a wildcard when the account has none', async () => {
    api.me.get.mockResolvedValue({ wildcard: null })
    renderSection()
    await waitFor(() => expect(screen.getByText(/claim/i)).toBeInTheDocument())
  })

  it('renders the wildcard host and status badge in the header', async () => {
    api.me.get.mockResolvedValue({ wildcard: { label: 'reyi' } })
    api.reverseProxy.getConfig.mockResolvedValue({
      destinationHost: 'h', destinationPort: 25565, forwardingMode: 'modern', forwardingSecret: 's3cret'
    })
    renderSection()
    await waitFor(() => expect(screen.getByText('reyi.mineroute.net')).toBeInTheDocument())
    expect(screen.getByText('Offline')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /go online/i })).toBeInTheDocument()
  })

  it('shows the destination form without forwarding controls', async () => {
    api.me.get.mockResolvedValue({ wildcard: { label: 'reyi' } })
    api.reverseProxy.getConfig.mockResolvedValue({
      destinationHost: 'h', destinationPort: 25565, forwardingMode: 'modern', forwardingSecret: 's3cret'
    })
    renderSection()
    await waitFor(() => expect(screen.getByLabelText(/destination/i)).toHaveValue('h'))
    expect(screen.queryByLabelText(/forwarding/i)).not.toBeInTheDocument()
  })

  it('calls pingDestination for both destination and proxy status panels', async () => {
    api.me.get.mockResolvedValue({ wildcard: { label: 'reyi' } })
    api.reverseProxy.getConfig.mockResolvedValue({
      destinationHost: 'h', destinationPort: 25565, forwardingMode: 'modern', forwardingSecret: 's3cret'
    })
    renderSection()
    await waitFor(() => expect(screen.getByLabelText(/destination/i)).toBeInTheDocument())
    // Wait for debounce (~600ms real timer) + ping calls to settle. A generous
    // timeout keeps this stable under full-suite load (the default 1000ms races
    // the debounce).
    // Both panels debounce independently (~600ms real timers), so await BOTH
    // calls inside one waitFor with a generous timeout — a bare assertion on the
    // destination call races its debounce under CI load.
    await waitFor(() => {
      expect(api.reverseProxy.pingDestination).toHaveBeenCalledWith('reyi.mineroute.net', 25565)
      expect(api.reverseProxy.pingDestination).toHaveBeenCalledWith('h', 25565)
    }, { timeout: 3000 })
  })

  it('saves host/port only (preserving forwarding) when going online', async () => {
    api.me.get.mockResolvedValue({ wildcard: { label: 'reyi' } })
    api.reverseProxy.getConfig.mockResolvedValue({
      destinationHost: 'd', destinationPort: 25565, forwardingMode: 'modern', forwardingSecret: 's3cret'
    })
    renderSection()
    await waitFor(() => expect(screen.getByLabelText(/destination/i)).toHaveValue('d'))
    fireEvent.click(screen.getByRole('button', { name: /go online/i }))
    await waitFor(() => expect(api.reverseProxy.saveConfig).toHaveBeenCalled())
    // Assert forwarding is preserved in the saved config
    const savedConfig = (api.reverseProxy.saveConfig as any).mock.calls[0][0]
    expect(savedConfig.destinationHost).toBe('d')
    expect(savedConfig.destinationPort).toBe(25565)
    expect(savedConfig.forwardingMode).toBe('modern')
    expect(savedConfig.forwardingSecret).toBe('s3cret')
  })

  it('opens the customization modal when Customize is clicked', async () => {
    api.me.get.mockResolvedValue({ wildcard: { label: 'reyi' } })
    api.reverseProxy.getConfig.mockResolvedValue({
      destinationHost: 'h', destinationPort: 25565, forwardingMode: 'none', forwardingSecret: null
    })
    renderSection()
    await waitFor(() => screen.getByRole('button', { name: /customize/i }))
    fireEvent.click(screen.getByRole('button', { name: /customize/i }))
    expect(await screen.findByRole('dialog', { name: /customize/i })).toBeInTheDocument()
  })

  const ready = async (): Promise<void> => {
    api.me.get.mockResolvedValue({ wildcard: { label: 'reyi' } })
    api.reverseProxy.getConfig.mockResolvedValue({ destinationHost: 'd', destinationPort: 25565, forwardingMode: 'none', forwardingSecret: null })
    renderSection()
    await waitFor(() => expect(screen.getByLabelText(/destination/i)).toHaveValue('d'))
  }

  it('Go Online runs the diagnosis first and stops on an error verdict', async () => {
    api.diagnose.run.mockResolvedValue({ verdict: 'error', steps: [{ id: 'login', status: 'error', diagnoses: [diagnosis('SERVER_ONLINE_MODE')] }] } as never)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: /go online/i }))
    expect(await screen.findByText('Your server is in online mode')).toBeInTheDocument()
    expect(api.reverseProxy.goOnline).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /go online anyway/i }))
    await waitFor(() => expect(api.reverseProxy.goOnline).toHaveBeenCalled())
  })

  it('Go Online proceeds directly on a warning verdict', async () => {
    api.diagnose.run.mockResolvedValue({ verdict: 'warning', steps: [] } as never)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: /go online/i }))
    await waitFor(() => expect(api.reverseProxy.goOnline).toHaveBeenCalled())
  })

  it('an error status shows its diagnosis', async () => {
    api.reverseProxy.status.mockResolvedValue({ state: 'error', message: 'x', diagnosis: diagnosis('CONN_REFUSED') } as never)
    await ready()
    expect(await screen.findByText('Connection refused')).toBeInTheDocument()
  })

  it('the Diagnose button opens the panel', async () => {
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Diagnose' }))
    await waitFor(() => expect(api.diagnose.run).toHaveBeenCalled())
  })
})

describe('ReverseProxySection Go Online robustness (review fixes)', () => {
  beforeEach(() => { vi.clearAllMocks(); api.reverseProxy.status.mockResolvedValue({ state: 'offline' }) })
  const ready2 = async (): Promise<void> => {
    api.me.get.mockResolvedValue({ wildcard: { label: 'reyi' } })
    api.reverseProxy.getConfig.mockResolvedValue({ destinationHost: 'd', destinationPort: 25565, forwardingMode: 'none', forwardingSecret: null })
    renderSection()
    await waitFor(() => expect(screen.getByLabelText(/destination/i)).toHaveValue('d'))
  }
  it('still goes online when the diagnosis itself fails', async () => {
    api.diagnose.run.mockRejectedValue(new Error('boom'))
    await ready2()
    fireEvent.click(screen.getByRole('button', { name: /go online/i }))
    await waitFor(() => expect(api.reverseProxy.goOnline).toHaveBeenCalled())
  })
  it('keeps Go Online disabled while "Go online anyway" is in progress', async () => {
    api.diagnose.run.mockResolvedValue({ verdict: 'error', steps: [{ id: 'login', status: 'error', diagnoses: [diagnosis('SERVER_ONLINE_MODE')] }] } as never)
    api.reverseProxy.goOnline.mockImplementation(() => new Promise<void>(() => {}))
    await ready2()
    fireEvent.click(screen.getByRole('button', { name: /go online/i }))
    fireEvent.click(await screen.findByRole('button', { name: /go online anyway/i }))
    await waitFor(() => expect(api.reverseProxy.goOnline).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('button', { name: /^go online$/i })).toBeDisabled()
  })
})

describe('ReverseProxySection badge (minor fix)', () => {
  it('the error badge names the problem', async () => {
    vi.clearAllMocks()
    api.diagnose.run.mockResolvedValue({ verdict: 'ok', steps: [] })
    api.me.get.mockResolvedValue({ wildcard: { label: 'reyi' } })
    api.reverseProxy.getConfig.mockResolvedValue({ destinationHost: 'd', destinationPort: 25565, forwardingMode: 'none', forwardingSecret: null })
    api.reverseProxy.status.mockResolvedValue({ state: 'error', message: 'x', diagnosis: diagnosis('CONN_REFUSED') } as never)
    renderSection()
    expect(await screen.findByText('Error: Connection refused')).toBeInTheDocument()
  })
})

describe('Diagnose uses the destination on screen (bug fix)', () => {
  it('runs the check against the edited, unsaved destination', async () => {
    vi.clearAllMocks()
    api.diagnose.run.mockResolvedValue({ verdict: 'ok', steps: [] })
    api.reverseProxy.status.mockResolvedValue({ state: 'offline' })
    api.me.get.mockResolvedValue({ wildcard: { label: 'reyi' } })
    api.reverseProxy.getConfig.mockResolvedValue({ destinationHost: '127.0.0.1', destinationPort: 25565, forwardingMode: 'none', forwardingSecret: null })
    renderSection()
    await waitFor(() => expect(screen.getByLabelText(/destination/i)).toHaveValue('127.0.0.1'))
    fireEvent.change(screen.getByLabelText(/destination/i), { target: { value: 'mc.hypixel.net' } })
    fireEvent.click(screen.getByRole('button', { name: 'Diagnose' }))
    await waitFor(() => expect(api.diagnose.run).toHaveBeenCalledWith({ destinationHost: 'mc.hypixel.net', destinationPort: 25565 }))
  })
})
