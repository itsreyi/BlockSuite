import { describe, it, expect } from 'vitest'
import { CATALOGUE, diagnosis, wikiAnchor, type DiagnosisCode } from '../../src/shared/diagnostics'

const codes = Object.keys(CATALOGUE) as DiagnosisCode[]

describe('diagnosis catalogue', () => {
  it('gives every code a category, severity, title, explanation and at least one fix step', () => {
    for (const c of codes) {
      const e = CATALOGUE[c]
      expect(['setup', 'server', 'network', 'account', 'bug'], c).toContain(e.category)
      expect(['error', 'warning', 'info'], c).toContain(e.severity)
      expect(e.title.trim(), c).not.toBe('')
      expect(e.explain.trim(), c).not.toBe('')
      expect(e.fix.length, c).toBeGreaterThan(0)
    }
  })
  it('has the bug fallback', () => {
    expect(CATALOGUE.UNKNOWN.category).toBe('bug')
  })
  it('builds a diagnosis with the catalogue defaults and optional overrides', () => {
    const d = diagnosis('CONN_REFUSED', { detail: 'ECONNREFUSED', at: '2026-10-08T00:00:00.000Z' })
    expect(d).toEqual({ code: 'CONN_REFUSED', category: 'network', severity: 'error', detail: 'ECONNREFUSED', at: '2026-10-08T00:00:00.000Z' })
    expect(diagnosis('SERVER_FULL', { severity: 'info' }).severity).toBe('info')
  })
  it('turns a code into a wiki anchor', () => {
    expect(wikiAnchor('NEEDS_MODERN_FORWARDING')).toBe('needs-modern-forwarding')
  })
  it('never uses an em dash in user-facing text', () => {
    for (const c of codes) expect(JSON.stringify(CATALOGUE[c]), c).not.toContain('—')
  })
})
