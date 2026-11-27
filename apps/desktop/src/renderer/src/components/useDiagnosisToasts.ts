import { useEffect, useRef } from 'react'
import { useToast } from '../ui/toast'
import { CATALOGUE, type Diagnosis } from '../../../shared/diagnostics'

export function shouldToast(last: Map<string, number>, d: Diagnosis, now: number, windowMs = 30_000): boolean {
  if (d.severity === 'info') return false
  const prev = last.get(d.code)
  if (prev !== undefined && now - prev < windowMs) return false
  last.set(d.code, now)
  return true
}

// Runtime diagnoses (a player refused by the destination, a proxy error) as toasts.
export function useDiagnosisToasts(): void {
  const { toast } = useToast()
  const last = useRef(new Map<string, number>())
  useEffect(() => window.api.diagnose.onEvent((d) => {
    if (!shouldToast(last.current, d, Date.now())) return
    const e = CATALOGUE[d.code]
    toast({ variant: d.severity === 'error' ? 'error' : 'warning', title: d.player ? `${d.player} couldn't join: ${e.title}` : e.title, body: e.explain })
  }), [toast])
}
