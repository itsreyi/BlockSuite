import { describe, it, expect } from 'vitest'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import type { CaptureConfig } from '../../src/shared/capture'
import { passesViewPolicy, filterByViewPolicy } from '../../src/renderer/src/capture/viewPolicy'

function ev(over: Partial<CaptureEventDto> & Pick<CaptureEventDto, 'type'>): CaptureEventDto {
  return {
    playerUuid: 'u1', username: 'A', playerIp: null, skin: null, message: null, command: null,
    focused: null, occurredAt: 't', module: 'mod-injector', serverHost: null, sessionMillis: null, locationKind: null, worldName: null, ...over
  }
}
const cfg = (captureCommands: CaptureConfig['captureCommands'], selectedCommands: string[] = []): CaptureConfig =>
  ({ captureCommands, selectedCommands })

describe('passesViewPolicy', () => {
  it('always passes chat and connect/disconnect regardless of policy', () => {
    for (const mode of ['all', 'selected', 'all_with_focus'] as const) {
      expect(passesViewPolicy(ev({ type: 'chat', message: 'hi' }), cfg(mode, []))).toBe(true)
      expect(passesViewPolicy(ev({ type: 'player_connect' }), cfg(mode, []))).toBe(true)
      expect(passesViewPolicy(ev({ type: 'player_disconnect' }), cfg(mode, []))).toBe(true)
    }
  })

  it('all / all_with_focus keep every command', () => {
    expect(passesViewPolicy(ev({ type: 'command', command: '/ban x' }), cfg('all'))).toBe(true)
    expect(passesViewPolicy(ev({ type: 'command', command: '/tp a b' }), cfg('all_with_focus'))).toBe(true)
  })

  it('selected keeps only listed commands, matched by first token without slash', () => {
    const c = cfg('selected', ['ban', '/kick'])
    expect(passesViewPolicy(ev({ type: 'command', command: '/ban Steve 7d' }), c)).toBe(true)
    expect(passesViewPolicy(ev({ type: 'command', command: 'kick Steve' }), c)).toBe(true)
    expect(passesViewPolicy(ev({ type: 'command', command: '/tp a b' }), c)).toBe(false)
    expect(passesViewPolicy(ev({ type: 'command', command: null }), c)).toBe(false)
  })
})

describe('filterByViewPolicy', () => {
  it('drops unlisted commands but keeps chat', () => {
    const events = [
      ev({ type: 'chat', message: 'hello' }),
      ev({ type: 'command', command: '/ban x' }),
      ev({ type: 'command', command: '/tp a b' })
    ]
    const out = filterByViewPolicy(events, cfg('selected', ['ban']))
    expect(out.map((e) => e.type + ':' + (e.message ?? e.command))).toEqual(['chat:hello', 'command:/ban x'])
  })
})
