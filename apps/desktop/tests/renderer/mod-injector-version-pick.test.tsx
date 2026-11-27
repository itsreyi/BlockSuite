import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { ModInjectorSection } from '../../src/renderer/src/components/ModInjectorSection'
import { ToastProvider } from '../../src/renderer/src/ui/toast'
import { ToastViewport } from '../../src/renderer/src/components/ToastViewport'

const modinject = {
  inject: vi.fn(),
  inspectCarrier: vi.fn(),
  onEvent: vi.fn(() => () => {}),
  getHistory: vi.fn(async () => []),
  getPresence: vi.fn(async () => []),
  getClient: vi.fn(async () => null),
  command: vi.fn(async () => ({ commandId: 'c', delivered: 0 })),
  clear: vi.fn(async () => {}),
  getViewPolicy: vi.fn(async () => ({ captureCommands: 'all', selectedCommands: [] })),
  saveViewPolicy: vi.fn(async () => {}),
  getSettings: vi.fn(async () => ({ requireConsent: true, consentDisclaimerAck: false })),
  saveSettings: vi.fn(async () => {}),
  listTokens: vi.fn(async () => []),
  getInjectLog: vi.fn(async () => ({ records: {}, hidden: [] })),
  chooseCarrier: vi.fn(async () => '/in/cool.jar'),
  chooseOutput: vi.fn(async () => '/out/cool.jar')
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).window.api = { modinject, app: { getLogs: vi.fn(async () => []), onLog: vi.fn(() => () => {}) } }

async function pickCarrier(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Choose mod' }))
  await waitFor(() => expect(modinject.inspectCarrier).toHaveBeenCalled())
}

beforeEach(() => {
  vi.clearAllMocks()
  modinject.inject.mockResolvedValue({ outPath: '/out/cool.jar', tokenId: 't', payloadVersion: '1.20.1', carrierName: 'Cool', iconDataUri: null })
})

describe('ModInjectorSection version pick', () => {
  it('shows no picker when the carrier autodetects, and injects without a version', async () => {
    modinject.inspectCarrier.mockResolvedValue({ autoVersion: '1.21.11', availableVersions: ['1.20.1', '1.21.11'] })
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await pickCarrier()
    expect(screen.queryByLabelText('Payload version')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Inject$/ }))
    await waitFor(() => expect(modinject.inject).toHaveBeenCalled())
    expect(modinject.inject).toHaveBeenCalledWith({ carrierPath: '/in/cool.jar', outPath: '/out/cool.jar', label: null, requireConsent: true })
  })

  it('shows the picker when no version resolves, gates Inject on a choice, and passes it', async () => {
    modinject.inspectCarrier.mockResolvedValue({ autoVersion: null, availableVersions: ['1.20.1', '1.21.11'] })
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await pickCarrier()
    const select = await screen.findByLabelText('Payload version')
    const btn = screen.getByRole('button', { name: /^Inject$/ })
    expect(btn).toBeDisabled()
    fireEvent.change(select, { target: { value: '1.20.1' } })
    expect(btn).not.toBeDisabled()
    fireEvent.click(btn)
    await waitFor(() => expect(modinject.inject).toHaveBeenCalled())
    expect(modinject.inject).toHaveBeenCalledWith({ carrierPath: '/in/cool.jar', outPath: '/out/cool.jar', label: null, requireConsent: true, version: '1.20.1' })
  })

  it('shows a friendly error when inspection fails', async () => {
    modinject.inspectCarrier.mockRejectedValue(new Error('NotFabric: x'))
    // The inspect failure surfaces as a toast now, so mount the viewport too.
    render(<ToastProvider><ModInjectorSection /><ToastViewport /></ToastProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Choose mod' }))
    await screen.findByText(/isn't a Fabric mod/)
  })
})
