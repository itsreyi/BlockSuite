import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { PlayerEntry } from '../../src/renderer/src/capture/model'
import { PlayerCard } from '../../src/renderer/src/capture/PlayerCard'

function player(over: Partial<PlayerEntry> = {}): PlayerEntry {
  return {
    playerUuid: 'u1', username: 'Steve', playerIp: '203.0.113.9', skin: null,
    online: true, connectedAt: 't1', disconnectedAt: null, lastEventAt: 't1', log: [], state: null, ...over
  }
}

describe('PlayerCard', () => {
  it('shows username, event counts, an online badge, and calls onSelect on click', () => {
    const onSelect = vi.fn()
    const p = player({
      log: [
        { type: 'chat', playerUuid: 'u1', username: 'Steve', playerIp: null, skin: null, message: 'hi', command: null, focused: null, occurredAt: 't1', module: 'reverse-proxy', serverHost: null, sessionMillis: null, locationKind: null, worldName: null },
        { type: 'command', playerUuid: 'u1', username: 'Steve', playerIp: null, skin: null, message: null, command: 'gm', focused: true, occurredAt: 't2', module: 'reverse-proxy', serverHost: null, sessionMillis: null, locationKind: null, worldName: null }
      ]
    })
    render(<PlayerCard player={p} selected={false} onSelect={onSelect} />)
    expect(screen.getByText('Steve')).toBeTruthy()
    expect(screen.getByText('2 events | 1 watched')).toBeTruthy()
    expect(screen.getByText(/online/i)).toBeTruthy()
    fireEvent.click(screen.getByText('Steve'))
    expect(onSelect).toHaveBeenCalledWith('u1')
  })

  it('renders offline styling', () => {
    const { container } = render(
      <PlayerCard player={player({ online: false })} selected={false} onSelect={vi.fn()} />
    )
    expect(container.querySelector('[data-variant="offline"]')).toBeTruthy()
    expect(screen.getByText('Offline')).toBeTruthy()
  })
})

describe('PlayerCard state line', () => {
  it.each([
    [{ kind: 'menu', worldName: null, serverHost: null }, 'In main menu'],
    [{ kind: 'singleplayer', worldName: 'New World', serverHost: null }, 'In singleplayer world New World'],
    [{ kind: 'multiplayer', worldName: null, serverHost: 'play.example.com' }, 'In server play.example.com']
  ] as const)('renders the label for %j', (state, label) => {
    render(<PlayerCard player={player({ state: { ...state } })} selected={false} onSelect={vi.fn()} />)
    expect(screen.getByText(label)).toBeTruthy()
    expect(screen.queryByText(/events \|/)).toBeNull()
  })

  it('keeps the events | watched line when there is no state (Reverse Proxy)', () => {
    render(<PlayerCard player={player({ state: null })} selected={false} onSelect={vi.fn()} />)
    expect(screen.getByText('0 events | 0 watched')).toBeTruthy()
  })
})

describe('PlayerCard clearing', () => {
  // Clearing moved out of the card entirely: it is now the Players box header's
  // single-bin (clear selected) and double-bin (clear all) buttons.
  it('renders no per-card clear control', () => {
    render(<PlayerCard player={player()} selected={false} onSelect={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /clear/i })).toBeNull()
  })
})
