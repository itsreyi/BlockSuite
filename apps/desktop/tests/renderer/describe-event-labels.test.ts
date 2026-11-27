import { describe, it, expect } from 'vitest'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import { describeEvent } from '../../src/renderer/src/capture/LogsPanel'

function ev(over: Partial<CaptureEventDto>): CaptureEventDto {
  return {
    type: 'player_connect', playerUuid: 'u1', username: 'Steve', playerIp: null, skin: null, message: null,
    command: null, focused: null, occurredAt: 't1', module: 'mod-injector', serverHost: null,
    sessionMillis: null, locationKind: null, worldName: null, ...over
  }
}

describe('describeEvent', () => {
  it('uses client open/closed for mod-injector connect/disconnect', () => {
    expect(describeEvent(ev({ type: 'player_connect' })).detail).toBe('Steve client open')
    expect(describeEvent(ev({ type: 'player_disconnect' })).detail).toBe('Steve client closed')
  })

  it('describes mod-injector state events', () => {
    expect(describeEvent(ev({ type: 'state', locationKind: 'singleplayer', worldName: 'New World' })).detail)
      .toBe('Steve entered singleplayer world New World')
    expect(describeEvent(ev({ type: 'state', locationKind: 'multiplayer', serverHost: 'play.example.com' })).detail)
      .toBe('Steve entered server play.example.com')
    expect(describeEvent(ev({ type: 'state', locationKind: 'menu' })).detail).toBe('Steve returned to main menu')
    expect(describeEvent(ev({ type: 'state', locationKind: 'menu' })).label).toBe('state')
  })

  it('leaves chat and command unchanged', () => {
    expect(describeEvent(ev({ type: 'chat', message: 'hi' })).detail).toBe('Steve: hi')
    expect(describeEvent(ev({ type: 'command', command: '/tp' })).detail).toBe('Steve: /tp')
  })

  it('keeps the existing phrasing for reverse-proxy events', () => {
    expect(describeEvent(ev({ type: 'player_connect', module: 'reverse-proxy' })).detail).toBe('Steve joined')
    expect(describeEvent(ev({ type: 'player_disconnect', module: 'reverse-proxy' })).detail).toBe('Steve left')
  })
})
