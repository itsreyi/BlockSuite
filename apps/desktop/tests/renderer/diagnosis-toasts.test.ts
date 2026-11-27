import { describe, it, expect } from 'vitest'
import { shouldToast } from '../../src/renderer/src/components/useDiagnosisToasts'
import { diagnosis } from '../../src/shared/diagnostics'

describe('shouldToast', () => {
  it('toasts errors and warnings once per code per 30 s, never info', () => {
    const last = new Map<string, number>()
    const e = diagnosis('NEEDS_MODERN_FORWARDING')
    expect(shouldToast(last, e, 0)).toBe(true)
    expect(shouldToast(last, e, 10_000)).toBe(false)
    expect(shouldToast(last, e, 31_000)).toBe(true)
    expect(shouldToast(last, diagnosis('NOT_WHITELISTED'), 0)).toBe(false)
  })
})
