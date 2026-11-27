import { describe, it, expect } from 'vitest'
import { bootReducer, initialState } from '../../src/renderer/src/boot/bootMachine'

describe('bootReducer', () => {
  it('starts connecting', () => {
    expect(initialState).toBe('connecting')
  })
  it('connectivity fail -> error, retry -> connecting', () => {
    expect(bootReducer('connecting', { type: 'CONNECTIVITY_FAIL' })).toBe('error')
    expect(bootReducer('error', { type: 'RETRY' })).toBe('connecting')
  })
  it('connectivity ok -> updating', () => {
    expect(bootReducer('connecting', { type: 'CONNECTIVITY_OK' })).toBe('updating')
  })
  it('update none -> checks session (login)', () => {
    expect(bootReducer('updating', { type: 'UPDATE_NONE' })).toBe('login')
  })
  it('update required stays updating (blocking screen)', () => {
    expect(bootReducer('updating', { type: 'UPDATE_REQUIRED' })).toBe('updating')
  })
  it('has session -> preparing, no session -> login', () => {
    expect(bootReducer('login', { type: 'HAS_SESSION' })).toBe('preparing')
    expect(bootReducer('login', { type: 'NO_SESSION' })).toBe('login')
  })
  it('login ok -> preparing', () => {
    expect(bootReducer('login', { type: 'LOGIN_OK' })).toBe('preparing')
  })
  it('ignores irrelevant events', () => {
    expect(bootReducer('ready', { type: 'CONNECTIVITY_OK' })).toBe('ready')
  })
  it('goes login -> preparing on a session, then preparing -> ready on ARTIFACTS_OK', () => {
    expect(bootReducer('login', { type: 'HAS_SESSION' })).toBe('preparing')
    expect(bootReducer('login', { type: 'LOGIN_OK' })).toBe('preparing')
    expect(bootReducer('preparing', { type: 'ARTIFACTS_OK' })).toBe('ready')
  })
  it('preparing -> error on ARTIFACTS_FAIL, and RETRY restarts the gate', () => {
    expect(bootReducer('preparing', { type: 'ARTIFACTS_FAIL' })).toBe('error')
    expect(bootReducer('error', { type: 'RETRY' })).toBe('connecting')
  })
})
