import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { DestinationStatus } from '../../../shared/mcping'
import { Icon } from '../ui/Icon'
import { IconButton } from '../ui/Button'
import { Skeleton } from '../ui/Skeleton'
import { MotdText } from './MotdText'

const DEBOUNCE_MS = 600
const POLL_MS = 10000

// Loading placeholder for a status card body (icon block + a few lines).
function StatusBodySkeleton(): JSX.Element {
  return (
    <div className="flex items-start gap-3">
      <Skeleton className="h-12 w-12 shrink-0" />
      <div className="flex-1 space-y-2 pt-1">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-3 w-1/3" />
      </div>
    </div>
  )
}

// A full status card in its loading state (title + refresh + body), for use while
// the whole Reverse Proxy screen is still loading its account/config.
export function StatusPanelSkeleton(): JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-8" />
      </div>
      <StatusBodySkeleton />
    </div>
  )
}

// A server-status card body: an uppercase title + a top-right refresh, then the
// pinged server's identity (icon, MOTD, players, version, latency) when reachable,
// or just the dashed icon placeholder + "Offline" when not. The title lives in the
// header row so it is never repeated inside the body.
// `refreshKey` re-pings immediately whenever it changes (e.g. the reverse-proxy
// going online/offline), instead of waiting for the next ~10s poll.
export function DestinationStatusPanel({ host, port, label = 'Destination status', refreshKey }: { host: string; port: number; label?: string; refreshKey?: string | number }): JSX.Element {
  const [status, setStatus] = useState<DestinationStatus | null>(null)
  const [tick, setTick] = useState(0)
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])
  // Drop the stale preview the instant the proxy state flips, so an offline proxy
  // never keeps showing the last online snapshot while the re-ping is in flight.
  useEffect(() => { setStatus(null) }, [refreshKey])
  const valid = host.trim() !== '' && Number.isInteger(port) && port >= 1 && port <= 65535

  useEffect(() => {
    if (!valid) { setStatus(null); return }
    let cancelled = false
    const ping = async (): Promise<void> => {
      // One retry on failure: a single SLP timeout is often transient (slow
      // backend), so don't flip to "Unreachable" until a second attempt also fails.
      let s = await window.api.reverseProxy.pingDestination(host, port)
      if (!s.reachable && !cancelled && mounted.current) {
        s = await window.api.reverseProxy.pingDestination(host, port)
      }
      if (!cancelled && mounted.current) setStatus(s)
    }
    const debounce = setTimeout(() => { void ping() }, DEBOUNCE_MS)
    const interval = setInterval(() => { void ping() }, POLL_MS)
    return () => { cancelled = true; clearTimeout(debounce); clearInterval(interval) }
  }, [host, port, valid, tick, refreshKey])

  const online = status?.reachable === true
  const faviconOk = online && typeof status!.favicon === 'string' && status!.favicon.startsWith('data:image/')

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-[.04em] text-muted">{label}</h2>
        <IconButton aria-label="Refresh status" onClick={() => { setStatus(null); setTick((t) => t + 1) }}><Icon icon={RefreshCw} size={16} /></IconButton>
      </div>

      {!valid ? (
        <p className="text-sm text-muted">Enter a destination to see its status.</p>
      ) : status == null ? (
        <StatusBodySkeleton />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            {faviconOk
              ? <img className="h-12 w-12 shrink-0 rounded-sm border border-border" src={status.favicon!} alt="" />
              : <span className="h-12 w-12 shrink-0 rounded-sm border border-dashed border-secondary" aria-hidden="true" />}
            <div className="min-w-0 flex-1">
              {online ? (
                <>
                  <div className="text-sm font-semibold text-text">{status.version || 'Minecraft Server'}</div>
                  <div className="text-xs text-muted">{`${status.playersOnline ?? 0}/${status.playersMax ?? 0} players`}</div>
                  <div className="text-xs text-success">{`${status.latencyMs ?? '?'} ms`}</div>
                </>
              ) : (
                <div className="text-sm text-muted">Unreachable</div>
              )}
            </div>
          </div>
          {online && (
            <div className="rounded-sm bg-surface-2 p-3 text-base leading-snug text-text">
              <MotdText runs={status.motdRuns} fallback={status.motd} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
