import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { CaptureFeed } from '../../src/renderer/src/capture/useCaptureFeed'
import type { PlayerEntry } from '../../src/renderer/src/capture/model'
import { LivePlayers } from '../../src/renderer/src/capture/LivePlayers'

beforeEach(() => {
  ;(globalThis as any).window.api = {
    capture: { geolocate: vi.fn().mockResolvedValue(null) },
    app: { getLogs: vi.fn().mockResolvedValue([]), onLog: vi.fn(() => () => {}) }
  }
})

function player(over: Partial<PlayerEntry> = {}): PlayerEntry {
  return {
    playerUuid: 'u1', username: 'Steve', playerIp: null, skin: null,
    online: true, connectedAt: 't1', disconnectedAt: null, lastEventAt: 't1', log: [], state: null, ...over
  }
}
function feed(over: Partial<CaptureFeed> = {}): CaptureFeed {
  return { players: [], selected: null, select: vi.fn(), clear: vi.fn(), loading: false, events: [], ...over }
}

describe('LivePlayers', () => {
  it('shows an empty state with no players', () => {
    render(<LivePlayers feed={feed()} />)
    expect(screen.getByText(/no player yet/i)).toBeTruthy()
  })

  it('renders a card per player and selects on click', () => {
    const select = vi.fn()
    render(<LivePlayers feed={feed({ players: [player({ playerUuid: 'u1', username: 'A' }), player({ playerUuid: 'u2', username: 'B', online: false })], select })} />)
    expect(screen.getByText('A')).toBeTruthy()
    expect(screen.getByText('B')).toBeTruthy()
    fireEvent.click(screen.getByText('A'))
    expect(select).toHaveBeenCalledWith('u1')
  })

  it('clear-all (double bin) calls feed.clear; disabled when empty', () => {
    const clear = vi.fn()
    const { rerender } = render(<LivePlayers feed={feed({ clear })} />)
    expect(screen.getByRole('button', { name: /clear all players/i })).toBeDisabled()
    rerender(<LivePlayers feed={feed({ clear, players: [player({ playerUuid: 'u1', username: 'A' })] })} />)
    const trash = screen.getByRole('button', { name: /clear all players/i })
    expect(trash).not.toBeDisabled()
    fireEvent.click(trash)
    expect(clear).toHaveBeenCalledTimes(1)
  })

  it('single bin toggles delete mode; a card click then removes just that player', () => {
    // No clearPlayer (Reverse Proxy): the delete button is absent.
    render(<LivePlayers feed={feed({ players: [player()] })} />)
    expect(screen.queryByRole('button', { name: /delete players/i })).toBeNull()

    // With clearPlayer (Mod Injector): a card click selects (opens) it...
    const clearPlayer = vi.fn()
    const select = vi.fn()
    const p = player({ playerUuid: 'u1', username: 'A' })
    render(<LivePlayers feed={feed({ players: [p], clearPlayer, select })} />)
    fireEvent.click(screen.getByText('A'))
    expect(select).toHaveBeenCalledWith('u1')
    expect(clearPlayer).not.toHaveBeenCalled()

    // ...until delete mode is on, where a card click removes that player.
    fireEvent.click(screen.getByRole('button', { name: /delete players/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete A' }))
    expect(clearPlayer).toHaveBeenCalledWith('u1')
  })

  it('renders the modal when a player is selected', () => {
    const sel = player({ playerUuid: 'u1', username: 'A' })
    render(<LivePlayers feed={feed({ players: [sel], selected: sel })} />)
    const dialog = screen.getByRole('dialog', { name: /A/i })
    expect(within(dialog).getByText('u1')).toBeTruthy() // UUID visible in Info tab
    expect(within(dialog).getByText(/online since/i)).toBeTruthy() // Status visible in Info tab
  })
})
