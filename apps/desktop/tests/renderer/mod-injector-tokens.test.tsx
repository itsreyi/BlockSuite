import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import { ModInjectorSection } from '../../src/renderer/src/components/ModInjectorSection'
import { ToastProvider } from '../../src/renderer/src/ui/toast'

const modinject = {
  inject: vi.fn(),
  inspectCarrier: vi.fn(),
  listTokens: vi.fn(),
  revokeToken: vi.fn(async () => {}),
  getInjectLog: vi.fn(async () => ({ records: {}, hidden: [] as string[] })),
  forgetToken: vi.fn(async () => {}),
  getSettings: vi.fn(async () => ({ requireConsent: true, consentDisclaimerAck: false })),
  saveSettings: vi.fn(async () => {}),
  onEvent: vi.fn(() => () => {}),
  getHistory: vi.fn(async () => []),
  getPresence: vi.fn(async () => []),
  getClient: vi.fn(async () => null),
  command: vi.fn(async () => ({ commandId: 'c', delivered: 0 })),
  clear: vi.fn(async () => {}),
  getViewPolicy: vi.fn(async () => ({ captureCommands: 'all', selectedCommands: [] })),
  saveViewPolicy: vi.fn(async () => {}),
  chooseCarrier: vi.fn(async () => '/in/cool.jar'),
  chooseOutput: vi.fn(async () => '/out/cool.jar')
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).window.api = { modinject, app: { getLogs: vi.fn(async () => []), onLog: vi.fn(() => () => {}) } }

const active = { id: 't1', wildcard: 'reyi', label: 'friends', createdAt: '2026-10-13T00:00:00Z', revokedAt: null }
const revoked = { id: 't2', wildcard: 'reyi', label: null, createdAt: '2026-10-12T00:00:00Z', revokedAt: '2026-10-13T01:00:00Z' }

const cardFor = async (name: string): Promise<HTMLElement> =>
  (await screen.findByText(name)).closest('[data-testid="mod-card"]') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  modinject.listTokens.mockResolvedValue([active, revoked])
  modinject.getInjectLog.mockResolvedValue({ records: {}, hidden: [] })
})

describe('ModInjectorSection mods', () => {
  it('shows an active card (by label when no local metadata) and never a plaintext token', async () => {
    const { container } = render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await screen.findByText('friends')
    expect(screen.getAllByTestId('mod-card')).toHaveLength(2)
    expect(container.textContent).not.toMatch(/mi_/)
  })

  it('enriches a card from the local inject log (name, version)', async () => {
    modinject.getInjectLog.mockResolvedValue({
      records: { t1: { tokenId: 't1', name: 'HoloScreen', version: '1.21.11', label: 'friends', iconDataUri: null, injectedAt: '2026-10-13T00:00:00Z' } },
      hidden: []
    })
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    const card = await cardFor('HoloScreen')
    expect(within(card).getByText(/v1\.21\.11/)).toBeTruthy()
  })

  it('revokes an active mod from the details modal (the only place to revoke)', async () => {
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await screen.findByText('friends')
    modinject.listTokens.mockResolvedValue([{ ...active, revokedAt: '2026-10-14T00:00:00Z' }, revoked])
    // The box itself has no revoke button — open the eye modal first.
    fireEvent.click(screen.getByRole('button', { name: 'Active mods details' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    await waitFor(() => expect(modinject.revokeToken).toHaveBeenCalledWith('t1'))
    await waitFor(() => expect(modinject.listTokens).toHaveBeenCalledTimes(2))
  })

  it('deletes a revoked mod from memory from the details modal', async () => {
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await screen.findByText('Unknown mod')
    fireEvent.click(screen.getByRole('button', { name: 'Revoked mods details' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(modinject.forgetToken).toHaveBeenCalledWith('t2'))
  })

  it('reveals card details (token id) only in the eye modal', async () => {
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await screen.findByText('friends')
    // The box shows no token id; it lives behind the eye modal.
    expect(screen.queryByText('t1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Active mods details' }))
    expect(await screen.findByText('t1')).toBeTruthy()
  })

  it('refreshes after a successful inject (output dialog comes after Inject)', async () => {
    modinject.inspectCarrier.mockResolvedValue({ autoVersion: '1.21.11', availableVersions: ['1.21.11'] })
    modinject.inject.mockResolvedValue({ outPath: '/out/cool.jar', tokenId: 't3', payloadVersion: '1.21.11', carrierName: 'Cool', iconDataUri: null })
    render(<ToastProvider><ModInjectorSection /></ToastProvider>)
    await screen.findByText('friends')
    fireEvent.click(screen.getByRole('button', { name: 'Choose mod' }))
    await waitFor(() => expect(modinject.inspectCarrier).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: /^Inject$/ }))
    await waitFor(() => expect(modinject.chooseOutput).toHaveBeenCalled())
    await waitFor(() => expect(modinject.inject).toHaveBeenCalled())
    await waitFor(() => expect(modinject.listTokens).toHaveBeenCalledTimes(2))
  })
})
