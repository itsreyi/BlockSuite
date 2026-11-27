import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { PlayerModal } from '../../src/renderer/src/capture/PlayerModal'
import { ToastProvider } from '../../src/renderer/src/ui/toast'
import type { PlayerEntry } from '../../src/renderer/src/capture/model'

beforeEach(() => {
  ;(globalThis as any).window.api = { capture: { geolocate: vi.fn().mockResolvedValue(null) } }
})

const player: PlayerEntry = {
  playerUuid: 'uuid-123', username: 'reyi', playerIp: '1.2.3.4', skin: null,
  online: true, connectedAt: '2026-09-24T10:00:00Z', disconnectedAt: null,
  lastEventAt: '2026-09-24T10:05:00Z',
  state: null,
  log: [
    { type: 'chat', message: 'hello', occurredAt: '2026-09-24T10:01:00Z', playerUuid: 'uuid-123', username: 'reyi', playerIp: '1.2.3.4', skin: null, command: null, focused: false } as any,
    { type: 'command', command: 'gamemode', focused: true, occurredAt: '2026-09-24T10:02:00Z', playerUuid: 'uuid-123', username: 'reyi', playerIp: '1.2.3.4', skin: null, message: null } as any,
    { type: 'command', command: 'help', focused: false, occurredAt: '2026-09-24T10:03:00Z', playerUuid: 'uuid-123', username: 'reyi', playerIp: '1.2.3.4', skin: null, message: null } as any
  ]
}

const player2: PlayerEntry = {
  playerUuid: 'uuid-456', username: 'steve', playerIp: '5.6.7.8', skin: null,
  online: true, connectedAt: '2026-09-24T10:30:00Z', disconnectedAt: null,
  lastEventAt: '2026-09-24T10:35:00Z',
  log: [],
  state: null
}

describe('PlayerModal', () => {
  it('is closed when player is null', () => {
    render(<PlayerModal player={null} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('shows Info by default with identity fields; IP is hidden until revealed', () => {
    render(<PlayerModal player={player} onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: /reyi/i })).toBeInTheDocument()
    expect(screen.getByText('uuid-123')).toBeInTheDocument()
    expect(screen.getByText('Online since')).toBeInTheDocument()
    expect(screen.getByText('2026-09-24T10:00:00Z')).toBeInTheDocument()
    // IP censored until the reveal button is clicked
    expect(screen.queryByText('1.2.3.4')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /reveal ip/i }))
    expect(screen.getByText('1.2.3.4')).toBeInTheDocument()
  })
  it('Chat tab shows only chat messages', () => {
    render(<PlayerModal player={player} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }))
    expect(screen.getByText('hello')).toBeInTheDocument()
    expect(screen.queryByText('gamemode')).toBeNull()
    expect(screen.queryByText('help')).toBeNull()
  })
  it('Focused tab shows only focused commands', () => {
    render(<PlayerModal player={player} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Watched' }))
    expect(screen.getByText('gamemode')).toBeInTheDocument()   // focused: true
    expect(screen.queryByText('help')).toBeNull()              // focused: false
    expect(screen.queryByText('hello')).toBeNull()             // chat, not a command
  })
  it('disables the skin download when there is no skin data URI (jsdom)', () => {
    render(<PlayerModal player={player} onClose={() => {}} />)
    const btn = screen.getByRole('button', { name: /download skin/i })
    expect(btn).toBeDisabled()
  })
  it('has no Client tab without a getClient handler (Reverse Proxy)', () => {
    render(<PlayerModal player={player} onClose={() => {}} />)
    expect(screen.queryByRole('tab', { name: 'Client' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Live' })).toBeNull()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Info', 'Chat', 'Watched', 'Actions'])
  })
  it('shows a selectable Client tab that renders ClientTab when getClient is provided (Mod Injector)', async () => {
    const getClient = vi.fn().mockResolvedValue({
      worlds: [{ name: 'Survival', lastPlayed: null }], servers: [], updatedAt: new Date().toISOString()
    })
    render(<PlayerModal player={player} onClose={() => {}} getClient={getClient} />)
    expect(getClient).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('tab', { name: 'Client' }))
    expect(await screen.findByText('Survival')).toBeInTheDocument()
    expect(getClient).toHaveBeenCalledWith('uuid-123')
  })
  it('resets to Info tab when a different player is opened', () => {
    const { rerender } = render(<PlayerModal player={player} onClose={() => {}} />)
    // Verify we're on Info by default
    expect(screen.getByText('uuid-123')).toBeInTheDocument()
    // Switch to Chat tab
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }))
    const chatTab = screen.getByRole('tab', { name: 'Chat' })
    expect(chatTab).toHaveAttribute('aria-selected', 'true')
    // Rerender with a different player (different playerUuid)
    rerender(<PlayerModal player={player2} onClose={() => {}} />)
    // Verify Info tab is now selected again
    const infoTab = screen.getByRole('tab', { name: 'Info' })
    expect(infoTab).toHaveAttribute('aria-selected', 'true')
    // Verify we're showing player2's info
    expect(screen.getByText('uuid-456')).toBeInTheDocument()
  })

  it('shows a Live tab only with sendCommand (Mod Injector) and renders the Live cards', () => {
    const sendCommand = vi.fn().mockResolvedValue({ commandId: 'c1', delivered: 1 })
    render(<ToastProvider><PlayerModal player={player} onClose={() => {}} sendCommand={sendCommand} onLive={() => () => {}} /></ToastProvider>)
    fireEvent.click(screen.getByRole('tab', { name: 'Live' }))
    expect(screen.getByText('Coordinates')).toBeInTheDocument()
    expect(sendCommand).toHaveBeenCalledWith('uuid-123', 'locate', { kind: 'locate', enabled: true })
  })

  it('Actions tab shows Mod Injector actions (Display/Run) and NOT the proxy kick when sendCommand is provided', () => {
    const sendCommand = vi.fn().mockResolvedValue({ commandId: 'c1', delivered: 1 })
    render(<ToastProvider><PlayerModal player={player} onClose={() => {}} sendCommand={sendCommand} /></ToastProvider>)
    fireEvent.click(screen.getByRole('tab', { name: 'Actions' }))
    expect(screen.getByText('Display')).toBeInTheDocument()
    expect(screen.getByText('Run')).toBeInTheDocument()
    expect(screen.queryByText('Kick from proxy')).toBeNull()
  })

  it('Actions tab shows the proxy kick (Reverse Proxy) and NOT the MI actions when sendCommand is absent', () => {
    render(<PlayerModal player={player} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Actions' }))
    expect(screen.getByText('Kick from proxy')).toBeInTheDocument()
    expect(screen.queryByText('Display')).toBeNull()
    expect(screen.queryByText('Run')).toBeNull()
  })
})
