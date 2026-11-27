import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import type { ClientSnapshotDto } from '@blocksuite2/contracts'

export type GetClient = (playerUuid: string) => Promise<ClientSnapshotDto | null>

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; snapshot: ClientSnapshotDto | null }

function humanizeAgo(ms: number): string {
  const diff = Math.max(0, Date.now() - ms)
  const unit = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'} ago`
  const s = Math.floor(diff / 1000)
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return unit(m, 'minute')
  const h = Math.floor(m / 60)
  if (h < 24) return unit(h, 'hour')
  return unit(Math.floor(h / 24), 'day')
}

function updatedLabel(iso: string | undefined): string {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isNaN(t) ? 'never' : humanizeAgo(t)
}

export function ClientTab({ playerUuid, getClient }: { playerUuid: string; getClient: GetClient }): JSX.Element {
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading' })
    let p: Promise<ClientSnapshotDto | null>
    try { p = getClient(playerUuid) } catch { p = Promise.reject(new Error('getClient failed')) }
    void Promise.resolve(p)
      .then((snapshot) => { if (!cancelled) setState({ status: 'ready', snapshot: snapshot ?? null }) })
      .catch(() => { if (!cancelled) setState({ status: 'error' }) })
    return () => { cancelled = true }
  }, [playerUuid, getClient])

  if (state.status === 'loading') return <p className="py-8 text-center text-sm text-muted">Loading client data…</p>
  if (state.status === 'error') return <p className="py-8 text-center text-sm text-error">Could not load client data.</p>

  const snap = state.snapshot
  const objs = (v: unknown): Record<string, unknown>[] =>
    Array.isArray(v) ? v.filter((e): e is Record<string, unknown> => typeof e === 'object' && e !== null) : []
  const str = (x: unknown): string => String(x ?? '')
  const worlds = objs(snap?.worlds)
  const servers = objs(snap?.servers)

  return (
    <div className="flex flex-col gap-4">
      <span className="text-xs text-muted">Updated {updatedLabel(snap?.updatedAt)}</span>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs uppercase tracking-[.04em] text-muted">Worlds ({worlds.length})</h3>
        {worlds.length === 0 ? (
          <p className="text-sm text-muted">No worlds reported yet.</p>
        ) : (
          <ul className="flex list-none flex-col gap-2 pl-0">
            {worlds.map((w, i) => (
              <li key={i} className="flex items-center justify-between gap-3 rounded-sm border border-border bg-surface-2 px-3 py-2">
                <span className="min-w-0 truncate text-sm text-text">{str(w.name)}</span>
                {typeof w.lastPlayed === 'number' && (
                  <span className="shrink-0 text-[11px] text-muted">{humanizeAgo(w.lastPlayed)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs uppercase tracking-[.04em] text-muted">Servers ({servers.length})</h3>
        {servers.length === 0 ? (
          <p className="text-sm text-muted">No servers reported yet.</p>
        ) : (
          <ul className="flex list-none flex-col gap-2 pl-0">
            {servers.map((s, i) => (
              <li key={i} className="flex items-center gap-3 rounded-sm border border-border bg-surface-2 p-3">
                {typeof s.icon === 'string' && /^[A-Za-z0-9+/=]+$/.test(s.icon)
                  ? <img src={`data:image/png;base64,${s.icon}`} alt="" className="h-10 w-10 shrink-0 [image-rendering:pixelated]" />
                  : <span aria-hidden className="h-10 w-10 shrink-0 rounded-sm border border-dashed border-secondary" />}
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-text">{str(s.name)}</span>
                  <span className="truncate text-xs text-muted">{str(s.address)}</span>
                  {str(s.motd) && <span className="truncate text-xs text-text">{str(s.motd)}</span>}
                </div>
                {str(s.players) && <span className="shrink-0 text-[11px] text-muted">{str(s.players)}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
