import { useEffect, useRef } from 'react'
import { useToast } from '../ui/toast'
import type { ReverseProxyState, ReverseProxyStatus } from '../../../shared/reverseProxy'
import { CATALOGUE } from '../../../shared/diagnostics'

// Subscribes once to the reverse-proxy status stream and surfaces meaningful
// transitions as toasts: an error (with its reason) and a fresh Online. Lives in
// the shell so it works on any page and survives the RD4 Reverse Proxy retheme.
export function useReverseProxyToasts(): void {
  const { toast } = useToast()
  const prev = useRef<ReverseProxyState | null>(null)
  useEffect(() => {
    let ignore = false
    const handle = (s: ReverseProxyStatus): void => {
      if (ignore) return
      const from = prev.current
      prev.current = s.state
      if (s.state === 'error') {
        const e = s.diagnosis ? CATALOGUE[s.diagnosis.code] : null
        const raw = s.diagnosis?.category === 'bug' ? s.message : undefined
        toast({ variant: 'error', title: e ? e.title : 'Tunnel error', body: raw ?? (e ? e.explain : s.message) })
      }
      else if (s.state === 'online' && from !== 'online') toast({ variant: 'success', title: 'Tunnel online' })
    }
    const unsub = window.api.reverseProxy.onStatus(handle)
    return () => { ignore = true; unsub() }
  }, [toast])
}
