import { describe, it, expect } from 'vitest'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import { captureReducer, orderedPlayers, logPreview, emptyFeed, LOG_CAP } from '../../src/renderer/src/capture/model'

function ev(over: Partial<CaptureEventDto> & Pick<CaptureEventDto, 'type' | 'playerUuid'>): CaptureEventDto {
  return {
    username: 'Steve', playerIp: '203.0.113.9', skin: null, message: null,
    command: null, focused: null, occurredAt: '2026-09-17T10:00:00.000Z', module: 'reverse-proxy', serverHost: null, sessionMillis: null, locationKind: null, worldName: null, ...over
  }
}

describe('captureReducer', () => {
  it('hydrated marks every replayed player offline (proxy is down after a restart)', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'chat', playerUuid: 'u1', message: 'hi', occurredAt: 't2' }))
    expect(s.players.u1.online).toBe(true)
    const h = captureReducer(s, { type: 'hydrated' })
    expect(h.players.u1.online).toBe(false)
    expect(h.players.u1.disconnectedAt).toBe('t2') // falls back to lastEventAt
  })

  it('keeps a flat chronological events log across players, kept by hydrated, dropped by clear', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'chat', playerUuid: 'u1', message: 'hi', occurredAt: 't2' }))
    s = captureReducer(s, ev({ type: 'player_connect', playerUuid: 'u2', occurredAt: 't3' }))
    expect(s.events).toHaveLength(3)
    expect(s.events.map((e) => e.type)).toEqual(['player_connect', 'chat', 'player_connect'])
    // hydrated keeps the events log
    expect(captureReducer(s, { type: 'hydrated' }).events).toHaveLength(3)
    // clear drops it
    expect(captureReducer(s, { type: 'clear' }).events).toEqual([])
  })

  it('player_connect adds an online entry with identity + connectedAt', () => {
    const s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', skin: 'sk', occurredAt: 't1' }))
    expect(s.order).toEqual(['u1'])
    expect(s.players.u1).toMatchObject({
      playerUuid: 'u1', username: 'Steve', playerIp: '203.0.113.9', skin: 'sk',
      online: true, connectedAt: 't1', disconnectedAt: null, lastEventAt: 't1', log: []
    })
  })

  it('a second connect updates identity and keeps the log', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'chat', playerUuid: 'u1', message: 'hi', occurredAt: 't2' }))
    s = captureReducer(s, ev({ type: 'player_connect', playerUuid: 'u1', username: 'Steve2', playerIp: '10.0.0.1', occurredAt: 't3' }))
    expect(s.players.u1.username).toBe('Steve2')
    expect(s.players.u1.playerIp).toBe('10.0.0.1')
    expect(s.players.u1.log).toHaveLength(1)
    expect(s.order).toEqual(['u1'])
  })

  it('player_disconnect flips offline, sets disconnectedAt, keeps entry + log', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'chat', playerUuid: 'u1', message: 'hi', occurredAt: 't2' }))
    s = captureReducer(s, ev({ type: 'player_disconnect', playerUuid: 'u1', occurredAt: 't3' }))
    expect(s.players.u1.online).toBe(false)
    expect(s.players.u1.disconnectedAt).toBe('t3')
    expect(s.players.u1.log).toHaveLength(1)
  })

  it('a disconnect for an unknown player creates an offline entry', () => {
    const s = captureReducer(emptyFeed, ev({ type: 'player_disconnect', playerUuid: 'ghost', occurredAt: 't1' }))
    expect(s.players.ghost).toMatchObject({ online: false, disconnectedAt: 't1' })
    expect(s.order).toEqual(['ghost'])
  })

  it('chat and command append to log and set lastEventAt; command carries focused', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'chat', playerUuid: 'u1', message: 'hello', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'command', playerUuid: 'u1', command: '/spawn', focused: true, occurredAt: 't2' }))
    expect(s.players.u1.online).toBe(true) // traffic implies presence
    expect(s.players.u1.log).toHaveLength(2)
    expect(s.players.u1.log[1]).toMatchObject({ type: 'command', command: '/spawn', focused: true })
    expect(s.players.u1.lastEventAt).toBe('t2')
  })

  it('log trims to LOG_CAP, dropping oldest', () => {
    let s = emptyFeed
    for (let i = 0; i < LOG_CAP + 5; i++) {
      s = captureReducer(s, ev({ type: 'chat', playerUuid: 'u1', message: `m${i}`, occurredAt: `t${i}` }))
    }
    expect(s.players.u1.log).toHaveLength(LOG_CAP)
    expect(s.players.u1.log[0].message).toBe('m5')
    expect(s.players.u1.log[LOG_CAP - 1].message).toBe(`m${LOG_CAP + 4}`)
  })

  it('keeps players isolated', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'chat', playerUuid: 'u2', message: 'x', occurredAt: 't2' }))
    expect(s.players.u1.log).toHaveLength(0)
    expect(s.players.u2.log).toHaveLength(1)
    expect(s.order).toEqual(['u1', 'u2'])
  })

  it('returns the same state reference for an out-of-union type', () => {
    const bad = ev({ type: 'weird' as CaptureEventDto['type'], playerUuid: 'u1' })
    expect(captureReducer(emptyFeed, bad)).toBe(emptyFeed)
  })
})

describe('orderedPlayers', () => {
  it('lists online before offline, each by lastEventAt desc', () => {
    let s = emptyFeed
    s = captureReducer(s, ev({ type: 'player_connect', playerUuid: 'on1', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'player_connect', playerUuid: 'on2', occurredAt: 't5' }))
    s = captureReducer(s, ev({ type: 'player_disconnect', playerUuid: 'off1', occurredAt: 't9' }))
    const ids = orderedPlayers(s).map((p) => p.playerUuid)
    expect(ids).toEqual(['on2', 'on1', 'off1'])
  })
})

describe('logPreview', () => {
  it('shows the last chat message, else last command, else null', () => {
    expect(logPreview({ log: [] } as never)).toBeNull()
    expect(logPreview({ log: [{ type: 'chat', message: 'hi', command: null }] } as never)).toBe('hi')
    expect(logPreview({ log: [{ type: 'command', message: null, command: '/tp' }] } as never)).toBe('/tp')
  })
})

describe('captureReducer state events (mod-injector)', () => {
  it('a state event sets player.state and lastEventAt without flipping online', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1', module: 'mod-injector' }))
    s = captureReducer(s, ev({
      type: 'state', playerUuid: 'u1', occurredAt: 't2', module: 'mod-injector',
      locationKind: 'singleplayer', worldName: 'New World', serverHost: null
    }))
    expect(s.players.u1.state).toEqual({ kind: 'singleplayer', worldName: 'New World', serverHost: null })
    expect(s.players.u1.online).toBe(true)
    expect(s.players.u1.lastEventAt).toBe('t2')
    expect(s.players.u1.log.map((e) => e.type)).toEqual(['state'])
    expect(s.events.map((e) => e.type)).toEqual(['player_connect', 'state'])
  })

  it('a state event does not bring an offline player online', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'player_disconnect', playerUuid: 'u1', occurredAt: 't2' }))
    s = captureReducer(s, ev({ type: 'state', playerUuid: 'u1', occurredAt: 't3', locationKind: 'menu' }))
    expect(s.players.u1.online).toBe(false)
    expect(s.players.u1.state).toEqual({ kind: 'menu', worldName: null, serverHost: null })
  })

  it('an unknown locationKind never throws and leaves state unset', () => {
    const s = captureReducer(emptyFeed, ev({ type: 'state', playerUuid: 'u1', locationKind: 'nether' }))
    expect(s.players.u1.state).toBeNull()
  })

  it('players default to state null', () => {
    const s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1' }))
    expect(s.players.u1.state).toBeNull()
  })
})

describe('captureReducer state reset on disconnect', () => {
  it('disconnect clears state and a later state event sets it again', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'state', playerUuid: 'u1', occurredAt: 't2', locationKind: 'multiplayer', serverHost: 'play.example.com' }))
    expect(s.players.u1.state).toEqual({ kind: 'multiplayer', worldName: null, serverHost: 'play.example.com' })
    s = captureReducer(s, ev({ type: 'player_disconnect', playerUuid: 'u1', occurredAt: 't3' }))
    expect(s.players.u1.state).toBeNull()
    expect(s.players.u1.online).toBe(false)
    s = captureReducer(s, ev({ type: 'state', playerUuid: 'u1', occurredAt: 't4', locationKind: 'menu' }))
    expect(s.players.u1.state).toEqual({ kind: 'menu', worldName: null, serverHost: null })
  })
})

describe('captureReducer clearPlayer', () => {
  it('removes one player, its order slot and its flat events, leaving others untouched', () => {
    let s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1' }))
    s = captureReducer(s, ev({ type: 'chat', playerUuid: 'u1', message: 'hi', occurredAt: 't2' }))
    s = captureReducer(s, ev({ type: 'player_connect', playerUuid: 'u2', occurredAt: 't3' }))
    const next = captureReducer(s, { type: 'clearPlayer', playerUuid: 'u1' })
    expect(next.players.u1).toBeUndefined()
    expect(next.order).toEqual(['u2'])
    expect(next.events.map((e) => e.playerUuid)).toEqual(['u2'])
    expect(next.players.u2).toBe(s.players.u2)
  })

  it('is a no-op for an unknown player', () => {
    const s = captureReducer(emptyFeed, ev({ type: 'player_connect', playerUuid: 'u1', occurredAt: 't1' }))
    expect(captureReducer(s, { type: 'clearPlayer', playerUuid: 'ghost' })).toEqual(s)
  })
})
