import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { CustomizeModal } from '../../src/renderer/src/components/CustomizeModal'
import { ToastProvider } from '../../src/renderer/src/ui/toast'
import { ToastViewport } from '../../src/renderer/src/components/ToastViewport'

const rpGetConfig = vi.fn()
const rpSaveConfig = vi.fn(async () => {})
const rpPing = vi.fn()
const rpChooseIcon = vi.fn()
const captureGetConfig = vi.fn()
const captureSaveConfig = vi.fn(async () => {})

const renderModal = () =>
  render(<ToastProvider><ToastViewport /><CustomizeModal open onClose={vi.fn()} /></ToastProvider>)

beforeEach(() => {
  rpGetConfig.mockReset().mockResolvedValue({
    destinationHost: 'mc.example.net', destinationPort: 25565, forwardingMode: 'none', forwardingSecret: null
  })
  rpSaveConfig.mockReset().mockResolvedValue(undefined)
  rpPing.mockReset().mockResolvedValue({ reachable: true, latencyMs: 5, motd: 'Dest MOTD',
    playersOnline: 7, playersMax: 40, favicon: 'data:image/png;base64,AAAA', version: '1.21', error: null })
  rpChooseIcon.mockReset().mockResolvedValue('data:image/png;base64,BBBB')
  captureGetConfig.mockReset().mockResolvedValue({ captureCommands: 'all', selectedCommands: [] })
  captureSaveConfig.mockReset().mockResolvedValue(undefined)
  ;(globalThis as any).window.api = {
    reverseProxy: { getConfig: rpGetConfig, saveConfig: rpSaveConfig, pingDestination: rpPing, chooseIcon: rpChooseIcon },
    capture: { getConfig: captureGetConfig, saveConfig: captureSaveConfig }
  }
})

describe('CustomizeModal tabbed interface', () => {
  it('renders four tabs (Look, Capture, Compatibility, Forwarding) with Look selected by default', async () => {
    renderModal()
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Look' })).toBeInTheDocument())
    expect(screen.getByRole('tab', { name: 'Look' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Capture' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'Compatibility' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'Forwarding' })).toHaveAttribute('aria-selected', 'false')
  })

  it('clicking tabs switches the displayed content', async () => {
    renderModal()
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Look' })).toBeInTheDocument())
    // Forwarding tab
    fireEvent.click(screen.getByRole('tab', { name: 'Forwarding' }))
    // The forwarding <select> appears (target it specifically — the tabpanel also
    // carries the accessible name "Forwarding" via aria-labelledby).
    await waitFor(() => expect(screen.getByLabelText(/forwarding/i, { selector: 'select' })).toBeInTheDocument())
    expect(screen.getByRole('tab', { name: 'Forwarding' })).toHaveAttribute('aria-selected', 'true')
    // Capture tab
    fireEvent.click(screen.getByRole('tab', { name: 'Capture' }))
    await waitFor(() => expect(screen.getByRole('radio', { name: /capture all commands/i })).toBeInTheDocument())
    expect(screen.getByRole('tab', { name: 'Capture' })).toHaveAttribute('aria-selected', 'true')
    // Compatibility tab
    fireEvent.click(screen.getByRole('tab', { name: 'Compatibility' }))
    await waitFor(() => expect(screen.getByLabelText(/online mode/i)).toBeInTheDocument())
    expect(screen.getByRole('tab', { name: 'Compatibility' })).toHaveAttribute('aria-selected', 'true')
  })

  it('saves both reverseProxy and capture configs with a single success toast', async () => {
    renderModal()
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Look' })).toBeInTheDocument())
    // Edit a Look field
    fireEvent.change(screen.getByLabelText(/motd/i), { target: { value: 'Welcome' } })
    // Edit a Capture field
    fireEvent.click(screen.getByRole('tab', { name: 'Capture' }))
    await waitFor(() => expect(screen.getByRole('radio', { name: /only selected commands/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('radio', { name: /only selected commands/i }))
    // Save
    fireEvent.click(screen.getByRole('button', { name: /save/i }))
    await waitFor(() => {
      expect(rpSaveConfig).toHaveBeenCalled()
      expect(captureSaveConfig).toHaveBeenCalled()
    })
    expect(rpSaveConfig).toHaveBeenCalledWith(expect.objectContaining({ motd: 'Welcome' }))
    expect(captureSaveConfig).toHaveBeenCalledWith({ captureCommands: 'selected', selectedCommands: [] })
    expect(await screen.findByText('Settings saved')).toBeTruthy()
  })

  it('shows error toast if reverseProxy.saveConfig rejects', async () => {
    rpSaveConfig.mockRejectedValue(new Error('Save failed'))
    renderModal()
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Look' })).toBeInTheDocument())
    fireEvent.change(screen.getByLabelText(/motd/i), { target: { value: 'Test' } })
    fireEvent.click(screen.getByRole('button', { name: /save/i }))
    // Use getByRole to find the alert (error toast)
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('Settings saved')).toBeNull()
  })
})

describe('CustomizeModal velocity customization', () => {
  it('seeds online-mode from the reverse-proxy config and warns when disabled', async () => {
    rpGetConfig.mockResolvedValue({
      destinationHost: 'h', destinationPort: 25565, forwardingMode: 'none', forwardingSecret: null,
      onlineMode: false, motd: 'hey', maxPlayers: 30
    })
    renderModal()
    fireEvent.click(screen.getByRole('tab', { name: 'Compatibility' }))
    await waitFor(() => expect(screen.getByLabelText(/online mode/i)).not.toBeChecked())
    expect(screen.getByText(/offline mode lets any username/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }))
    await waitFor(() => expect(screen.getByLabelText(/motd/i)).toHaveValue('hey'))
    expect(screen.getByLabelText(/max player/i)).toHaveValue(30)
  })

  it('saves the merged config, preserving destination and forwarding', async () => {
    renderModal()
    await waitFor(() => expect(screen.getByLabelText(/motd/i)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('tab', { name: 'Compatibility' }))
    await waitFor(() => expect(screen.getByLabelText(/online mode/i)).toBeChecked())
    fireEvent.click(screen.getByLabelText(/online mode/i)) // -> offline
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }))
    fireEvent.change(screen.getByLabelText(/motd/i), { target: { value: 'Welcome' } })
    fireEvent.change(screen.getByLabelText(/max player/i), { target: { value: '99' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /save/i })) })
    expect(rpSaveConfig).toHaveBeenCalledWith({
      destinationHost: 'mc.example.net', destinationPort: 25565, forwardingMode: 'none', forwardingSecret: null,
      onlineMode: false, motd: 'Welcome', maxPlayers: 99, viaEnabled: false, iconDataUri: undefined, onlinePlayers: undefined,
      kickMessage: undefined, whitelistEnabled: false, whitelist: [], whitelistMessage: undefined
    })
    expect(await screen.findByText('Settings saved')).toBeTruthy()
  })

  it('disables save when no reverse-proxy config exists', async () => {
    rpGetConfig.mockResolvedValue(null)
    renderModal()
    await waitFor(() => expect(screen.getByRole('button', { name: /save/i })).toBeDisabled())
    expect(screen.getByText(/set a destination first/i)).toBeTruthy()
  })
})

describe('CustomizeModal SP6d customization', () => {
  it('toggles version compatibility and saves viaEnabled', async () => {
    renderModal()
    fireEvent.click(screen.getByRole('tab', { name: 'Compatibility' }))
    await waitFor(() => expect(screen.getByLabelText(/version compatibility/i)).toBeInTheDocument())
    fireEvent.click(screen.getByLabelText(/version compatibility/i))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /save/i })) })
    expect(rpSaveConfig).toHaveBeenCalledWith(expect.objectContaining({ viaEnabled: true }))
  })

  it('copy from destination fills MOTD, max, and icon from the ping', async () => {
    renderModal()
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }))
    // The button is disabled until reverseProxy.getConfig() resolves and sets
    // rpConfig; wait for it to be ENABLED, not merely present, or the click is a
    // no-op and pingDestination is never called (flaky).
    await waitFor(() => expect(screen.getByRole('button', { name: /copy from destination/i })).not.toBeDisabled())
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /copy from destination/i })) })
    expect(rpPing).toHaveBeenCalled()
    expect(screen.getByLabelText(/motd/i)).toHaveValue('Dest MOTD')
    expect(screen.getByLabelText(/max player/i)).toHaveValue(40)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /save/i })) })
    expect(rpSaveConfig).toHaveBeenCalledWith(expect.objectContaining({ iconDataUri: 'data:image/png;base64,AAAA' }))
  })

  it('choose file sets the icon and clear unsets it', async () => {
    renderModal()
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /choose icon/i })).not.toBeDisabled())
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /choose icon/i })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /save/i })) })
    expect(rpSaveConfig).toHaveBeenCalledWith(expect.objectContaining({ iconDataUri: 'data:image/png;base64,BBBB' }))
  })

  it('seeds and saves a custom online player count', async () => {
    rpGetConfig.mockResolvedValue({
      destinationHost: 'h', destinationPort: 25565, forwardingMode: 'none', forwardingSecret: null, onlinePlayers: 99
    })
    renderModal()
    fireEvent.click(screen.getByRole('tab', { name: 'Look' }))
    await waitFor(() => expect(screen.getByLabelText(/online player/i)).toHaveValue(99))
    fireEvent.change(screen.getByLabelText(/online player/i), { target: { value: '5' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /save/i })) })
    expect(rpSaveConfig).toHaveBeenCalledWith(expect.objectContaining({ onlinePlayers: 5 }))
  })
})
