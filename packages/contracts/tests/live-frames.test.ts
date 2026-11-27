import { describe, it, expect } from 'vitest'
import type { CommandAction, CommandParams, LivePositionDto, LiveFrameDto } from '../src/index'

describe('live tab wire contract', () => {
  it('accepts watch/locate command actions and params', () => {
    const actions: CommandAction[] = ['watch', 'locate']
    const params: CommandParams[] = [
      { kind: 'watch', enabled: true },
      { kind: 'locate', enabled: false },
    ]
    expect(actions).toEqual(['watch', 'locate'])
    expect(params.map((p) => p.kind)).toEqual(['watch', 'locate'])
  })
  it('LivePositionDto shape', () => {
    const p: LivePositionDto = {
      kind: 'position', module: 'mod-injector', playerUuid: 'u', x: 1, y: 2, z: 3,
      dimension: 'minecraft:overworld', locationKind: null, worldName: null, serverHost: null,
    }
    expect(p.dimension).toBe('minecraft:overworld')
  })
  it('LiveFrameDto shape', () => {
    const f: LiveFrameDto = {
      kind: 'watch_frame', module: 'mod-injector', playerUuid: 'u',
      dataUri: 'data:image/jpeg;base64,AA==', width: 2, height: 1, seq: 7,
    }
    expect(f.seq).toBe(7)
  })
})
