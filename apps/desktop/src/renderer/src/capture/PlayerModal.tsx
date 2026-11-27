import type { JSX } from 'react'
import { useState, useEffect } from 'react'
import { Download, EyeOff, Copy, UserX } from 'lucide-react'
import type { GeoLocation } from '../../../shared/geo'
import type { PlayerEntry } from './model'
import { useFullSkinDataUri } from './fullSkin'
import { useSkinBody } from './skinBody'
import { isWatchedCommand } from './viewPolicy'
import { ClientTab, type GetClient } from './ClientTab'
import { ModinjectActions, type AckEvents } from './ModinjectActions'
import { LiveTab, type OnLive } from './LiveTab'
import type { CommandAction, CommandParams, ModinjectCommandResponse } from '@blocksuite2/contracts'
import { Modal } from '../ui/Modal'
import { NavTab, onTabListKeyDown } from '../ui/NavTab'
import { Button, IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { cn } from '../ui/utils'

type Tab = 'info' | 'chat' | 'focused' | 'client' | 'actions' | 'live'
const TABS: { key: Tab; label: string }[] = [
  { key: 'info', label: 'Info' },
  { key: 'chat', label: 'Chat' },
  { key: 'focused', label: 'Watched' },
  { key: 'client', label: 'Client' },
  { key: 'actions', label: 'Actions' },
  { key: 'live', label: 'Live' }
]

type KickState = { status: 'idle' | 'kicking' | 'done' | 'error'; message?: string }

export function PlayerModal({ player, onClose, watchedCommands, getClient, sendCommand, ackEvents, onLive }: {
  player: PlayerEntry | null
  onClose: () => void
  watchedCommands?: string[]
  // Mod Injector only: when provided, a read-only "Client" tab is shown.
  getClient?: GetClient
  // Mod Injector only: when provided, the Actions tab shows the MI actions
  // (Display/Run) instead of the Reverse-Proxy "Kick from proxy".
  sendCommand?: (playerUuid: string, action: CommandAction, params: CommandParams) => Promise<ModinjectCommandResponse>
  ackEvents?: AckEvents
  onLive?: OnLive
}): JSX.Element {
  const tabs = TABS.filter((t) => (t.key !== 'client' || getClient) && (t.key !== 'live' || sendCommand))
  const [tab, setTab] = useState<Tab>('info')
  const [showIp, setShowIp] = useState(false)
  const [showGeo, setShowGeo] = useState(false)
  const [geo, setGeo] = useState<GeoLocation | null | undefined>(undefined)
  const [kick, setKick] = useState<KickState>({ status: 'idle' })
  useEffect(() => { setTab('info'); setShowIp(false); setShowGeo(false); setGeo(undefined); setKick({ status: 'idle' }) }, [player?.playerUuid])
  const skinUri = useFullSkinDataUri(player?.skin ?? null, player?.playerUuid)
  const bodyUri = useSkinBody(player?.skin ?? null, 8, player?.playerUuid)

  const ip = player?.playerIp ?? null
  // Look the IP up as soon as a player is opened so the (blurred) map can render.
  useEffect(() => {
    if (!ip) { setGeo(null); return }
    let cancelled = false
    const p = window.api.capture.geolocate?.(ip)
    if (!p) { setGeo(null); return }
    void p.then((g) => { if (!cancelled) setGeo(g) }).catch(() => { if (!cancelled) setGeo(null) })
    return () => { cancelled = true }
  }, [ip])
  const copyGeo = async (): Promise<void> => {
    if (!geo) return
    const lines = [
      `City: ${geo.city || '—'}`,
      `Region: ${geo.region || '—'}`,
      `Country: ${geo.country || '—'}`,
      `ZIP: ${geo.zip || '—'}`,
      `Timezone: ${geo.timezone || '—'}`,
      `Coordinates: ${geo.lat != null && geo.lon != null ? `${geo.lat}, ${geo.lon}` : '—'}`,
      `ISP: ${geo.isp || '—'}`,
      `Org: ${geo.org || '—'}`,
      `AS: ${geo.as || '—'}`
    ]
    try { await navigator.clipboard.writeText(lines.join('\n')) } catch { /* noop */ }
  }
  const doKick = async (): Promise<void> => {
    if (!player) return
    setKick({ status: 'kicking' })
    try {
      await window.api.reverseProxy.kickPlayer(player.playerUuid)
      setKick({ status: 'done' })
    } catch (err) {
      setKick({ status: 'error', message: err instanceof Error ? err.message : 'Kick failed' })
    }
  }

  return (
    <Modal open={player !== null} onClose={onClose} title={player?.username ?? ''}>
      {player && (
        <>
          <div role="tablist" aria-label="Player detail" className="mb-4 flex gap-1" onKeyDown={onTabListKeyDown}>
            {tabs.map((t) => (
              <NavTab
                key={t.key}
                id={`player-tab-${t.key}`}
                controls="player-tabpanel"
                label={t.label}
                active={tab === t.key}
                onClick={() => setTab(t.key)}
              />
            ))}
          </div>

          <div id="player-tabpanel" role="tabpanel" aria-labelledby={`player-tab-${tab}`} tabIndex={0} className="-mx-2 h-[432px] overflow-y-auto px-2">
          {tab === 'info' && (
            <div className="flex h-full flex-col gap-4">
            <div className="flex flex-col gap-4 sm:flex-row">
              {/* Left: the character model, equal width, download icon top-right */}
              <div className="relative flex flex-1 items-center justify-center rounded-sm border border-border bg-surface-2 p-4">
                <div className="absolute right-2 top-2">
                  {skinUri ? (
                    <a
                      href={skinUri}
                      download={`${player.username}.png`}
                      aria-label="Download skin"
                      className="focus-ring grid h-8 w-8 place-items-center rounded-sm border border-border bg-surface text-text hover:border-secondary"
                    >
                      <Icon icon={Download} size={16} />
                    </a>
                  ) : (
                    <IconButton aria-label="Download skin" disabled>
                      <Icon icon={Download} size={16} />
                    </IconButton>
                  )}
                </div>
                {bodyUri
                  ? <img src={bodyUri} alt="" className="h-44 w-auto [image-rendering:pixelated]" />
                  : <span aria-hidden className="h-44 w-24 rounded-sm border border-dashed border-secondary" />}
              </div>

              {/* Right: identity fields */}
              <div className="flex flex-1 flex-col gap-3">
                <Field label="Username" value={player.username} />
                <Field label="UUID" value={player.playerUuid} />
                <div className="flex flex-col gap-1">
                  <span className="text-xs uppercase tracking-[.04em] text-muted">IP</span>
                  {!player.playerIp ? (
                    <span className="text-sm text-muted">—</span>
                  ) : showIp ? (
                    <button
                      type="button"
                      onClick={() => setShowIp(false)}
                      aria-label="Hide IP"
                      title="Click to hide"
                      className="focus-ring w-fit rounded-sm text-left text-sm text-text"
                    >{player.playerIp}</button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowIp(true)}
                      aria-label="Reveal IP"
                      className="focus-ring group w-fit rounded-sm bg-surface-2 px-2 py-0.5 text-left text-sm"
                    >
                      <span className="tracking-widest text-muted group-hover:hidden">•••••••••</span>
                      <span className="hidden text-primary-text group-hover:inline">Click to reveal</span>
                    </button>
                  )}
                </div>
                <Field
                  label={player.online ? 'Online since' : 'Offline since'}
                  value={(player.online ? player.connectedAt : player.disconnectedAt) ?? '—'}
                />
              </div>
            </div>

            {/* Geolocation: all IP geo fields, censored behind an eye toggle, filling the rest */}
            <div className="flex min-h-0 flex-1 flex-col rounded-sm border border-border bg-surface-2 p-3">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs uppercase tracking-[.04em] text-muted">Geolocation</span>
                <IconButton aria-label="Copy geolocation" disabled={!geo} onClick={() => void copyGeo()}>
                  <Icon icon={Copy} size={16} />
                </IconButton>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {!player.playerIp ? (
                  <span className="text-sm text-muted">—</span>
                ) : geo === undefined ? (
                  <span className="text-sm text-muted">Loading location…</span>
                ) : !geo ? (
                  <span className="text-sm text-muted">Location unavailable</span>
                ) : showGeo ? (
                  <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                    <Field label="City" value={geo.city || '—'} />
                    <Field label="Region" value={geo.region || '—'} />
                    <Field label="Country" value={geo.country || '—'} />
                    <Field label="ZIP" value={geo.zip || '—'} />
                    <Field label="Timezone" value={geo.timezone || '—'} />
                    <Field label="Coordinates" value={geo.lat != null && geo.lon != null ? `${geo.lat}, ${geo.lon}` : '—'} />
                    <Field label="ISP" value={geo.isp || '—'} />
                    <Field label="Org" value={geo.org || '—'} />
                    <Field label="AS" value={geo.as || '—'} />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowGeo(true)}
                    aria-label="Reveal geolocation"
                    title="Click to reveal"
                    className="focus-ring grid h-full w-full place-items-center rounded-sm"
                  >
                    <span className="flex flex-col items-center gap-2 text-muted">
                      <Icon icon={EyeOff} size={30} />
                      <span className="text-sm">Click to reveal</span>
                    </span>
                  </button>
                )}
              </div>
            </div>
            </div>
          )}

          {tab === 'chat' && (
            <LogList rows={player.log.filter((e) => e.type === 'chat').reverse()} empty="No chat yet." kind="chat" />
          )}
          {tab === 'focused' && (
            <LogList rows={player.log.filter((e) => isWatchedCommand(e, watchedCommands)).reverse()} empty="No watched commands yet." kind="command" />
          )}
          {tab === 'client' && getClient && (
            <ClientTab playerUuid={player.playerUuid} getClient={getClient} />
          )}
          {tab === 'actions' && sendCommand && (
            <ModinjectActions
              online={player.online}
              send={(action, params) => sendCommand(player.playerUuid, action, params)}
              ackEvents={ackEvents}
            />
          )}
          {tab === 'live' && sendCommand && (
            <LiveTab
              online={player.online}
              playerUuid={player.playerUuid}
              send={(action, params) => sendCommand(player.playerUuid, action, params)}
              onLive={onLive}
            />
          )}
          {tab === 'actions' && !sendCommand && (
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-4 rounded-sm border border-border bg-surface-2 p-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-text">Kick from proxy</span>
                    <span className="group relative inline-flex">
                      <span
                        tabIndex={0}
                        role="img"
                        aria-label="Kick message help"
                        aria-describedby="kick-help-tip"
                        className="focus-ring grid h-4 w-4 cursor-help place-items-center rounded-full border border-border text-[10px] font-bold text-muted"
                      >?</span>
                      <span
                        id="kick-help-tip"
                        role="tooltip"
                        className="pointer-events-none absolute left-0 top-6 z-10 hidden w-60 rounded-sm border border-border bg-surface/80 p-2 text-xs text-text shadow-lg backdrop-blur group-hover:block group-focus-within:block"
                      >
                        Customize this message in Destination → Look → Messages.
                      </span>
                    </span>
                  </div>
                  <span className="text-xs text-muted">Disconnect the player from the proxy.</span>
                  {kick.status === 'done' && <span className="text-xs text-primary-text">Kick sent.</span>}
                  {kick.status === 'error' && <span className="text-xs text-error">{kick.message}</span>}
                </div>
                <Button
                  onClick={() => void doKick()}
                  disabled={!player.online || kick.status === 'kicking'}
                  className="shrink-0"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon icon={UserX} size={16} />
                    {kick.status === 'kicking' ? 'Kicking…' : 'Kick'}
                  </span>
                </Button>
              </div>
              {!player.online && (
                <span className="text-xs text-muted">Player is offline, actions unavailable.</span>
              )}
            </div>
          )}
          </div>
        </>
      )}
    </Modal>
  )
}

function Field({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-[.04em] text-muted">{label}</span>
      <span className="truncate text-sm text-text">{value}</span>
    </div>
  )
}

function fmtTime(iso: string): string {
  const t = Date.parse(iso)
  return Number.isNaN(t) ? iso : new Date(t).toLocaleTimeString()
}

function LogList({ rows, empty, kind }: {
  rows: PlayerEntry['log']
  empty: string
  kind: 'chat' | 'command'
}): JSX.Element {
  if (rows.length === 0) {
    return <p className="py-8 text-center text-sm text-muted">{empty}</p>
  }
  return (
    <ul className="flex list-none flex-col gap-2 pl-0">
      {rows.map((e, i) => (
        <li
          key={`${e.occurredAt}-${i}`}
          className="flex items-start justify-between gap-3 border-b border-border/60 pb-2 last:border-0"
        >
          <span className={cn('min-w-0 break-words text-sm text-text', kind === 'command' && 'font-mono')}>
            {kind === 'command' ? e.command : e.message}
          </span>
          <span className="shrink-0 text-[11px] text-muted">{fmtTime(e.occurredAt)}</span>
        </li>
      ))}
    </ul>
  )
}
