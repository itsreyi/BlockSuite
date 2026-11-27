import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import type { JSX } from 'react'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import { useCaptureFeed } from '../../src/renderer/src/capture/useCaptureFeed'

let emit: (e: CaptureEventDto) => void
const unsub = vi.fn()

beforeEach(() => {
  emit = () => {}
  unsub.mockClear()
  ;(globalThis as any).window.api = {
    capture: {
      getHistory: vi.fn().mockResolvedValue([]),
      clearHistory: vi.fn().mockResolvedValue(undefined),
      onEvent: vi.fn((cb: (e: CaptureEventDto) => void) => { emit = cb; return unsub })
    }
  }
})

function ev(over: Partial<CaptureEventDto> & Pick<CaptureEventDto, 'type' | 'playerUuid'>): CaptureEventDto {
  return {
    username: 'Steve', playerIp: null, skin: null, message: null, command: null,
    focused: null, occurredAt: 't1', module: 'reverse-proxy', serverHost: null, sessionMillis: null, locationKind: null, worldName: null, ...over
  }
}

function Harness(): JSX.Element {
  const feed = useCaptureFeed()
  return (
    <div>
      <ul>{feed.players.map((p) => <li key={p.playerUuid} onClick={() => feed.select(p.playerUuid)}>{p.username}:{p.online ? 'on' : 'off'}</li>)}</ul>
      <button data-testid="select-ghost" onClick={() => feed.select('ghost')}>ghost</button>
      <p data-testid="selected">{feed.selected ? feed.selected.playerUuid : 'none'}</p>
    </div>
  )
}

describe('useCaptureFeed presence seed', () => {
  it('seeds online players from getPresence AFTER hydrate (not wiped)', async () => {
    const source = {
      getHistory: vi.fn().mockResolvedValue([ev({ type: 'player_connect', playerUuid: 'u1', username: 'Ada', module: 'mod-injector' })]),
      getPresence: vi.fn().mockResolvedValue([{ playerUuid: 'u1', username: 'Ada', playerIp: '1.2.3.4', skin: null }]),
      onEvent: vi.fn(() => () => {})
    }
    function H(): JSX.Element {
      const feed = useCaptureFeed(source)
      return <ul>{feed.players.map((p) => <li key={p.playerUuid}>{p.username}:{p.online ? 'on' : 'off'}</li>)}</ul>
    }
    render(<H />)
    await act(async () => {})
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Ada:on'])
  })

  it('without getPresence, history-only players stay offline', async () => {
    const source = {
      getHistory: vi.fn().mockResolvedValue([ev({ type: 'player_connect', playerUuid: 'u1', username: 'Ada' })]),
      onEvent: vi.fn(() => () => {})
    }
    function H(): JSX.Element {
      const feed = useCaptureFeed(source)
      return <ul>{feed.players.map((p) => <li key={p.playerUuid}>{p.username}:{p.online ? 'on' : 'off'}</li>)}</ul>
    }
    render(<H />)
    await act(async () => {})
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Ada:off'])
  })
})

describe('useCaptureFeed', () => {
  it('renders dispatched events, online-first ordering, and unsubscribes on unmount', async () => {
    const { unmount } = render(<Harness />)
    await act(async () => {}) // let getHistory resolve, then the live subscription attaches
    act(() => { emit(ev({ type: 'player_connect', playerUuid: 'u1', username: 'A', occurredAt: 't1' })) })
    act(() => { emit(ev({ type: 'player_disconnect', playerUuid: 'u2', username: 'B', occurredAt: 't2' })) })
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['A:on', 'B:off'])
    unmount()
    expect(unsub).toHaveBeenCalledTimes(1)
  })

  it('select resolves selected live, and to null for an absent uuid', async () => {
    render(<Harness />)
    await act(async () => {})
    act(() => { emit(ev({ type: 'player_connect', playerUuid: 'u1', username: 'A' })) })
    act(() => { screen.getByText('A:on').click() })
    expect(screen.getByTestId('selected').textContent).toBe('u1')
    act(() => { emit(ev({ type: 'chat', playerUuid: 'u1', message: 'hi', occurredAt: 't9' })) })
    expect(screen.getByTestId('selected').textContent).toBe('u1') // still resolves after new events
  })

  it('select for an absent uuid resolves selected to null', async () => {
    render(<Harness />)
    await act(async () => {})
    act(() => { screen.getByTestId('select-ghost').click() })
    expect(screen.getByTestId('selected').textContent).toBe('none')
  })
})

describe('useCaptureFeed clear', () => {
  const presence = [{ playerUuid: 'u1', username: 'Ada', playerIp: '1.2.3.4', skin: null }]
  function mi(over: Record<string, unknown> = {}) {
    return {
      getHistory: vi.fn().mockResolvedValue([
        ev({ type: 'player_connect', playerUuid: 'u1', username: 'Ada', module: 'mod-injector' }),
        ev({ type: 'chat', playerUuid: 'u1', username: 'Ada', message: 'hi', module: 'mod-injector' }),
        ev({ type: 'chat', playerUuid: 'u2', username: 'Bob', message: 'yo', module: 'mod-injector' })
      ]),
      getPresence: vi.fn().mockResolvedValue(presence),
      clearHistory: vi.fn().mockResolvedValue(undefined),
      clearPlayer: vi.fn().mockResolvedValue(undefined),
      onEvent: vi.fn(() => () => {}),
      ...over
    }
  }
  function H({ source }: { source: ReturnType<typeof mi> }): JSX.Element {
    const feed = useCaptureFeed(source)
    return (
      <div>
        <ul>{feed.players.map((p) => <li key={p.playerUuid}>{p.username}:{p.online ? 'on' : 'off'}:{p.log.length}</li>)}</ul>
        <button data-testid="clear" onClick={feed.clear}>clear</button>
        <button data-testid="clear-u1" onClick={() => feed.clearPlayer?.('u1')}>clear u1</button>
        <p data-testid="has-clear-player">{feed.clearPlayer ? 'yes' : 'no'}</p>
      </div>
    )
  }
  const items = (): string[] => screen.queryAllByRole('listitem').map((li) => li.textContent ?? '')

  it('Mod Injector clear calls the server and keeps the online player with an empty log', async () => {
    const source = mi()
    render(<H source={source} />)
    await act(async () => {})
    expect(items()).toEqual(['Ada:on:1', 'Bob:off:1'])
    await act(async () => { screen.getByTestId('clear').click() })
    expect(source.clearHistory).toHaveBeenCalledTimes(1)
    expect(source.getPresence).toHaveBeenCalledTimes(2)
    expect(items()).toEqual(['Ada:on:0'])
  })

  it('Reverse Proxy clear never touches presence and empties the roster', async () => {
    const source = {
      getHistory: vi.fn().mockResolvedValue([ev({ type: 'player_connect', playerUuid: 'u1', username: 'Ada' })]),
      clearHistory: vi.fn().mockResolvedValue(undefined),
      onEvent: vi.fn(() => () => {})
    }
    function R(): JSX.Element {
      const feed = useCaptureFeed(source)
      return (
        <div>
          <ul>{feed.players.map((p) => <li key={p.playerUuid}>{p.username}</li>)}</ul>
          <button data-testid="clear" onClick={feed.clear}>clear</button>
          <p data-testid="has-clear-player">{feed.clearPlayer ? 'yes' : 'no'}</p>
        </div>
      )
    }
    render(<R />)
    await act(async () => {})
    expect(screen.getByTestId('has-clear-player').textContent).toBe('no')
    await act(async () => { screen.getByTestId('clear').click() })
    expect(source.clearHistory).toHaveBeenCalledTimes(1)
    expect(items()).toEqual([])
  })

  it('clearPlayer removes the player, calls the source, and re-seeds it if still online', async () => {
    const source = mi()
    render(<H source={source} />)
    await act(async () => {})
    expect(screen.getByTestId('has-clear-player').textContent).toBe('yes')
    await act(async () => { screen.getByTestId('clear-u1').click() })
    expect(source.clearPlayer).toHaveBeenCalledWith('u1')
    expect(items()).toEqual(['Ada:on:0', 'Bob:off:1'])
  })

  it('clearPlayer leaves an offline player removed', async () => {
    const source = mi({ getPresence: vi.fn().mockResolvedValue([]) })
    render(<H source={source} />)
    await act(async () => {})
    await act(async () => { screen.getByTestId('clear-u1').click() })
    expect(items()).toEqual(['Bob:off:1'])
  })
})
