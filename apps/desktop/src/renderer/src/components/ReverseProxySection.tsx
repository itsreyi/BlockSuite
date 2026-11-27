import type { JSX } from 'react'
import { useEffect, useState, useCallback, useRef } from 'react'
import { Pencil, Power, Stethoscope } from 'lucide-react'
import type { MeResponse } from '@blocksuite2/contracts'
import type { ReverseProxyState, ReverseProxyStatus, ReverseProxyConfig } from '../../../shared/reverseProxy'
import { WildcardClaim } from './WildcardClaim'
import { DestinationStatusPanel, StatusPanelSkeleton } from './DestinationStatusPanel'
import { CustomizeModal } from './CustomizeModal'
import { DiagnosePanel } from './DiagnosePanel'
import { DiagnosisView } from './DiagnosisView'
import { CATALOGUE, type DiagnoseResult } from '../../../shared/diagnostics'
import { Card, CardHeader, CardContent } from '../ui/Card'
import { IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Input } from '../ui/Input'
import { Badge } from '../ui/Badge'
import { Skeleton } from '../ui/Skeleton'

const BADGE: Record<ReverseProxyState, string> = {
  offline: 'Offline',
  starting: 'Starting…',
  online: 'Online',
  error: 'Error'
}
const PROXY_PORT = 25565

type DestForm = { destinationHost: string; destinationPort: number }
const DEFAULT_FORM: DestForm = { destinationHost: '127.0.0.1', destinationPort: 25565 }

export function ReverseProxySection(): JSX.Element {
  const [me, setMe] = useState<MeResponse | null>(null)
  const [meError, setMeError] = useState<string | null>(null)
  const [form, setForm] = useState<DestForm>(DEFAULT_FORM)
  const [status, setStatus] = useState<ReverseProxyStatus>({ state: 'offline' })
  const [pending, setPending] = useState(false)
  // Go Online must wait until the persisted config has loaded into `form`;
  // otherwise a click while `form` is still DEFAULT_FORM would save + go online
  // with the default 127.0.0.1:25565 destination, clobbering the real one.
  const [formLoaded, setFormLoaded] = useState(false)
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [diagOpen, setDiagOpen] = useState<null | 'inspect' | 'gate'>(null)
  const [gateResult, setGateResult] = useState<DiagnoseResult | null>(null)

  const unmountedRef = useRef(false)
  useEffect(() => () => { unmountedRef.current = true }, [])

  const refreshMe = useCallback(async (isStale: () => boolean = () => false): Promise<void> => {
    try {
      const m = await window.api.me.get()
      if (isStale()) return
      setMe(m)
      setMeError(null)
    } catch (err) {
      if (!isStale()) setMeError(err instanceof Error ? err.message : 'Failed to load account.')
    }
  }, [])

  useEffect(() => {
    let ignore = false
    void refreshMe(() => ignore)
    return () => { ignore = true }
  }, [refreshMe])

  useEffect(() => {
    if (!me?.wildcard) return
    let ignore = false
    void window.api.reverseProxy.getConfig().then((cfg) => {
      if (ignore) return
      if (cfg) setForm({ destinationHost: cfg.destinationHost, destinationPort: cfg.destinationPort })
      setFormLoaded(true)
    }).catch(() => { if (!ignore) setFormLoaded(true) })
    return () => { ignore = true }
  }, [me])

  useEffect(() => {
    let ignore = false
    let pushed = false
    void window.api.reverseProxy.status().then((s) => { if (!ignore && !pushed) setStatus(s) })
    const unsubscribe = window.api.reverseProxy.onStatus((s) => { pushed = true; if (!ignore) setStatus(s) })
    return () => { ignore = true; unsubscribe() }
  }, [])

  const claim = useCallback(async (label: string): Promise<void> => {
    await window.api.wildcard.claim(label)
    await refreshMe(() => unmountedRef.current)
  }, [refreshMe])

  const isStopped = status.state === 'offline' || status.state === 'error'

  const toggle = useCallback(async (): Promise<void> => {
    setPending(true)
    try {
      if (isStopped) {
        const current = await window.api.reverseProxy.getConfig()
        const defaults: ReverseProxyConfig = {
          destinationHost: '127.0.0.1',
          destinationPort: 25565,
          forwardingMode: 'none',
          forwardingSecret: null
        }
        await window.api.reverseProxy.saveConfig({
          ...defaults,
          ...(current ?? {}),
          ...form
        } as ReverseProxyConfig)
        // Check the destination first (saved above, so it is what is on screen);
        // a real incompatibility opens the panel with "Go online anyway".
        // If the check itself fails, fail open: going online will report why.
        const r = await window.api.diagnose.run().catch(() => null)
        if (r?.verdict === 'error') { setGateResult(r); setDiagOpen('gate'); return }
        await window.api.reverseProxy.goOnline()
      } else {
        await window.api.reverseProxy.goOffline()
      }
    } catch {
      /* handled by parent via status.message */
    } finally {
      setPending(false)
    }
  }, [isStopped, form])

  if (meError) return <p role="alert" className="text-error">{meError}</p>
  if (!me) {
    // Whole-screen skeleton so the three cards appear together (not piecemeal)
    // once the account + config finish loading.
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <div className="flex items-center gap-2">
          {/* A real Badge with hidden text as the sizer: this row is then the
              exact height of the loaded Offline/Online badge, so nothing below
              shifts when the account resolves and the real header replaces this. */}
          <Badge variant="offline" aria-hidden="true" className="w-16 animate-pulse text-transparent">Offline</Badge>
          <div className="flex-1" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="md:col-span-1">
            <CardHeader action={<div className="flex items-center gap-1"><Skeleton className="h-8 w-8" /><Skeleton className="h-8 w-8" /></div>}>Destination</CardHeader>
            <CardContent className="flex flex-col gap-3">
              {/* Match the real label (text-xs, 16px line) + Input (38px) heights
                  exactly, so the box does not grow when content replaces this. */}
              <div className="flex flex-col gap-1"><Skeleton className="h-4 w-20" /><Skeleton className="h-[38px] w-full" /></div>
              <div className="flex flex-col gap-1"><Skeleton className="h-4 w-12" /><Skeleton className="h-[38px] w-full" /></div>
            </CardContent>
          </Card>
          <Card className="md:col-span-1"><StatusPanelSkeleton /></Card>
          <Card className="md:col-span-1"><StatusPanelSkeleton /></Card>
        </div>
      </div>
    )
  }
  if (!me.wildcard) return <WildcardClaim onClaim={claim} />

  const badgeVariant = status.state === 'online' ? 'online' : status.state === 'error' ? 'error' : 'offline'
  const proxyHost = `${me.wildcard.label}.mineroute.net`

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Badge variant={badgeVariant}>{status.state === 'error' && status.diagnosis ? `Error: ${CATALOGUE[status.diagnosis.code].title}` : BADGE[status.state]}</Badge>
        <div className="flex-1" />
        <div className="text-muted">{proxyHost}</div>
      </div>

      {status.state === 'error' && status.diagnosis && (
        <Card><DiagnosisView diagnosis={status.diagnosis} /></Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-1">
          <CardHeader
            action={
              <div className="flex items-center gap-1">
                <IconButton aria-label="Diagnose" onClick={() => { setGateResult(null); setDiagOpen('inspect') }}>
                  <Icon icon={Stethoscope} size={16} />
                </IconButton>
                <IconButton aria-label="Customize" onClick={() => setCustomizeOpen(true)}>
                  <Icon icon={Pencil} size={16} />
                </IconButton>
                <IconButton
                  aria-label={isStopped ? 'Go Online' : 'Go Offline'}
                  disabled={pending || (isStopped && !formLoaded)}
                  onClick={toggle}
                  className={status.state === 'online' ? 'text-success' : status.state === 'error' ? 'text-error' : 'text-muted'}
                >
                  <Icon icon={Power} size={16} />
                </IconButton>
              </div>
            }
          >Destination</CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted" htmlFor="rp-destination-host">Destination</label>
              <Input
                id="rp-destination-host"
                value={form.destinationHost}
                onChange={(e) => setForm({ ...form, destinationHost: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted" htmlFor="rp-destination-port">Port</label>
              <Input
                id="rp-destination-port"
                type="number"
                value={form.destinationPort}
                onChange={(e) => setForm({ ...form, destinationPort: Number(e.target.value) })}
              />
            </div>
          </CardContent>
        </Card>

        <Card className="md:col-span-1">
          <DestinationStatusPanel host={form.destinationHost} port={form.destinationPort} label="Destination status" refreshKey={status.state} />
        </Card>

        <Card className="md:col-span-1">
          <DestinationStatusPanel host={proxyHost} port={PROXY_PORT} label="Proxy status" refreshKey={status.state} />
        </Card>
      </div>

      <DiagnosePanel
        open={diagOpen !== null}
        mode={diagOpen ?? 'inspect'}
        initial={diagOpen === 'gate' ? gateResult ?? undefined : undefined}
        onClose={() => setDiagOpen(null)}
        destination={form}
        onFix={() => setCustomizeOpen(true)}
        onGoAnyway={() => {
          setPending(true)
          void window.api.reverseProxy.goOnline()
            .catch(() => { /* status shows why */ })
            .finally(() => setPending(false))
        }}
      />
      <CustomizeModal open={customizeOpen} onClose={() => setCustomizeOpen(false)} />
    </div>
  )
}
