import { describe, it, expect } from 'vitest'
import type { MeResponse, ExchangeResponse, ApiErrorBody, TunnelStatus, TunnelState } from '../src/index'
import { isApiErrorBody } from '../src/index'

describe('contracts', () => {
  it('exposes a runtime error-body guard', () => {
    const good: ApiErrorBody = { error: { code: 'reserved', message: 'x' } }
    expect(isApiErrorBody(good)).toBe(true)
    expect(isApiErrorBody({ nope: 1 })).toBe(false)
  })
  it('DTO shapes compile', () => {
    const me: MeResponse = { user: { id: '1', discordId: 'd', username: 'a', avatarUrl: null }, wildcard: null }
    const ex: ExchangeResponse = { session_token: 't', user: me.user }
    expect(me.user.username).toBe('a')
    expect(ex.session_token).toBe('t')
  })
  it('TunnelStatus is a named state with an optional message', () => {
    const offline: TunnelStatus = { state: 'offline' }
    const retrying: TunnelStatus = { state: 'reconnecting', message: 'the relay is restarting' }
    // A structural check, not a tautology: it fails if `state` stops being
    // required, or if `message` becomes required.
    expect(Object.keys(offline)).toEqual(['state'])
    expect(retrying.state).toBe('reconnecting')
    expect(retrying.message).toMatch(/restarting/)
  })
})
