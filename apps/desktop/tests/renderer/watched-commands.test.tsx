import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import type { CaptureFeed } from '../../src/renderer/src/capture/useCaptureFeed'
import type { PlayerEntry } from '../../src/renderer/src/capture/model'
import { LivePlayers } from '../../src/renderer/src/capture/LivePlayers'
import { isWatchedCommand } from '../../src/renderer/src/capture/viewPolicy'

beforeEach(() => {
  ;(globalThis as any).window.api = {
    capture: { geolocate: vi.fn().mockResolvedValue(null) },
    app: { getLogs: vi.fn().mockResolvedValue([]), onLog: vi.fn(() => () => {}) }
  }
})

function cmd(command: string, focused?: boolean, at = 't1'): CaptureEventDto {
  return { type: 'command', username: 'Steve', playerUuid: 'u1', occurredAt: at, command, focused } as CaptureEventDto
}
function feedWith(events: CaptureEventDto[], selected = false): CaptureFeed {
  const p: PlayerEntry = {
    playerUuid: 'u1', username: 'Steve', playerIp: null, skin: null, online: true,
    connectedAt: 't1', disconnectedAt: null, lastEventAt: 't1', log: events, state: null
  }
  return { players: [p], selected: selected ? p : null, select: vi.fn(), clear: vi.fn(), loading: false, events }
}
const labels = (): string[] =>
  screen.queryAllByText(/^(watched|command)$/i).map((n) => (n.textContent ?? '').toLowerCase())

describe('isWatchedCommand', () => {
  it('matches the watch list by normalised command name', () => {
    expect(isWatchedCommand(cmd('/ban Steve'), ['/ban'])).toBe(true)
    expect(isWatchedCommand(cmd('/BAN Steve'), ['ban'])).toBe(true)
    expect(isWatchedCommand(cmd('/kick Steve'), ['/ban'])).toBe(false)
  })
  it('falls back to focused when no list is given', () => {
    expect(isWatchedCommand(cmd('/x', true))).toBe(true)
    expect(isWatchedCommand(cmd('/x', false))).toBe(false)
  })
})

describe('watched commands in the logs', () => {
  it('labels a listed command watched even when not focused; others stay command', () => {
    render(<LivePlayers feed={feedWith([cmd('/ban Steve', false), cmd('/home', false)])} watchedCommands={['/ban']} />)
    expect(labels()).toEqual(['watched', 'command'])
  })

  it('re-marks live when the watch list changes', () => {
    const f = feedWith([cmd('/ban Steve', false), cmd('/home', false)])
    const { rerender } = render(<LivePlayers feed={f} watchedCommands={['/ban']} />)
    expect(labels()).toEqual(['watched', 'command'])
    rerender(<LivePlayers feed={f} watchedCommands={['/home']} />)
    expect(labels()).toEqual(['command', 'watched'])
    rerender(<LivePlayers feed={f} watchedCommands={[]} />)
    expect(labels()).toEqual(['command', 'command'])
  })

  it('Reverse Proxy path (no list) still follows the focused flag', () => {
    render(<LivePlayers feed={feedWith([cmd('/ban Steve', true), cmd('/home', false)])} />)
    expect(labels()).toEqual(['watched', 'command'])
  })
})

describe('watched commands in the player modal', () => {
  const watchedTab = (): HTMLElement => {
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('tab', { name: /watched/i }))
    return dialog
  }

  it('lists listed commands only', () => {
    render(<LivePlayers feed={feedWith([cmd('/ban Steve', false), cmd('/home', false)], true)} watchedCommands={['/ban']} />)
    const dialog = watchedTab()
    expect(within(dialog).getByText('/ban Steve')).toBeTruthy()
    expect(within(dialog).queryByText('/home')).toBeNull()
  })

  it('without a list uses the focused flag', () => {
    render(<LivePlayers feed={feedWith([cmd('/ban Steve', true), cmd('/home', false)], true)} />)
    const dialog = watchedTab()
    expect(within(dialog).getByText('/ban Steve')).toBeTruthy()
    expect(within(dialog).queryByText('/home')).toBeNull()
  })
})
