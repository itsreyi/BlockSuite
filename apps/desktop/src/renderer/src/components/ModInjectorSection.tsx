import type { JSX } from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Syringe, Upload, Pencil, Eye } from 'lucide-react'
import type { CaptureEventDto, ModinjectTokenSummary, CommandAction, CommandParams } from '@blocksuite2/contracts'
import type { CaptureConfig } from '../../../shared/capture'
import { Card, CardHeader, CardContent } from '../ui/Card'
import { IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Badge } from '../ui/Badge'
import { Skeleton } from '../ui/Skeleton'
import { useToast } from '../ui/toast'
import { LivePlayers } from '../capture/LivePlayers'
import { useCaptureFeed, type CaptureFeed, type CaptureSource } from '../capture/useCaptureFeed'
import type { PlayerEntry } from '../capture/model'
import { passesViewPolicy } from '../capture/viewPolicy'
import { friendlyInjectError } from './injectErrors'
import { partitionMods } from './modinjectMods'
import { ModCard } from './ModCard'
import { ModDetailsModal } from './ModDetailsModal'
import { ModInjectorCustomizeModal } from './ModInjectorCustomizeModal'
import type { InjectLog } from '../../../shared/modinjectInjectLog'

// A scrollable card list with a hidden scrollbar and a bottom fade: the top card
// is fully opaque and cards fade out toward the bottom edge of the box. Fills the
// box and scrolls inside it, so the box footprint stays fixed with any list length.
const SCROLL_FADE = 'flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5 '
  + '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden '
  + '[mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)]'

// The three boxes are equal thirds in the 3-column grid and share one fixed height
// matching the Reverse Proxy tab (canonical). That tab's row is sized by its
// DESTINATION card — a p-6 Card with a header + two labeled inputs — whose baseline
// height is 226px: padding+border 50 + header (32px icon row + mb-4) 48 + content
// (2×[label 16 + gap-1 4 + input 38] + gap-3 12) 128. We pin to that exact value so
// the boxes line up instead of shrinking to their content (they scroll inside).
const BOX = 'md:col-span-1 flex h-[226px] flex-col'

// Loading placeholder for a mod list (Active/Revoked) while the owner's tokens
// load — the same card shape as ModCard, so the box does not jump when real
// cards replace it. Mirrors the Reverse Proxy tab's skeletons.
function ModListSkeleton(): JSX.Element {
  return (
    <div className="flex flex-col gap-2" aria-busy="true">
      {[0, 1].map((i) => (
        <div key={i} className="flex items-center gap-3 rounded-md border border-border bg-bg p-3">
          <Skeleton className="h-8 w-8 shrink-0 rounded" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function ModInjectorSection(): JSX.Element {
  const { toast } = useToast()
  const [carrierPath, setCarrierPath] = useState<string | null>(null)
  const [injecting, setInjecting] = useState(false)
  // Version pick: only when the carrier declares no resolvable Minecraft version.
  const [pickVersions, setPickVersions] = useState<string[] | null>(null)
  const [version, setVersion] = useState('')
  const [customizeOpen, setCustomizeOpen] = useState(false)
  // Which box's eye modal is open (the only place to revoke / delete).
  const [detailsBox, setDetailsBox] = useState<null | 'active' | 'revoked'>(null)

  // Owner tokens: summaries only (the plaintext is never retrievable). Merged with
  // the local inject log (name/version/icon, captured at inject time on this PC).
  const [tokens, setTokens] = useState<ModinjectTokenSummary[]>([])
  const [injectLog, setInjectLog] = useState<InjectLog>({ records: {}, hidden: [] })
  const [tokenError, setTokenError] = useState<string | null>(null)
  const [tokensLoaded, setTokensLoaded] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const refreshTokens = async (): Promise<void> => {
    try {
      const [t, log] = await Promise.all([window.api.modinject.listTokens(), window.api.modinject.getInjectLog()])
      setTokens(t); setInjectLog(log); setTokenError(null)
    } catch {
      setTokenError('Could not load your tokens.')
    } finally {
      setTokensLoaded(true)
    }
  }
  useEffect(() => { void refreshTokens() }, [])
  const { active: activeMods, revoked: revokedMods } = useMemo(() => partitionMods(tokens, injectLog), [tokens, injectLog])
  const revoke = async (id: string): Promise<void> => {
    setBusyId(id)
    try {
      await window.api.modinject.revokeToken(id)
    } catch {
      toast({ variant: 'error', title: 'Revoke failed', body: 'Could not revoke that token.' })
      setBusyId(null)
      return
    }
    await refreshTokens()
    setBusyId(null)
    toast({ variant: 'success', title: 'Mod revoked' })
  }
  // "Delete from memory": local-only hide (the server row stays revoked).
  const forget = async (id: string): Promise<void> => {
    setBusyId(id)
    try {
      await window.api.modinject.forgetToken(id)
    } catch {
      toast({ variant: 'error', title: 'Delete failed', body: 'Could not remove that mod from memory.' })
      setBusyId(null)
      return
    }
    await refreshTokens()
    setBusyId(null)
    toast({ variant: 'success', title: 'Removed from memory' })
  }

  // View policy (a per-owner display filter; the mod always captures all). Edited
  // in the Customize modal; re-read here so the live feed filter stays in sync.
  const [policy, setPolicy] = useState<CaptureConfig>({ captureCommands: 'all', selectedCommands: [] })
  const refreshPolicy = useCallback((): void => {
    void window.api.modinject.getViewPolicy()
      .then((p) => setPolicy((cur) => (cur.captureCommands === p.captureCommands
        && cur.selectedCommands.length === p.selectedCommands.length
        && cur.selectedCommands.every((c, i) => c === p.selectedCommands[i]) ? cur : p)))
      .catch(() => { /* keep defaults */ })
  }, [])
  useEffect(() => { refreshPolicy() }, [refreshPolicy])

  // A stable, UNFILTERED source: the feed subscribes once and holds every event.
  // The command view policy is applied at render time below, so changing it never
  // re-fetches history and never resurrects events the user cleared.
  const source = useMemo<CaptureSource>(() => ({
    getHistory: () => window.api.modinject.getHistory(),
    getPresence: () => window.api.modinject.getPresence(),
    clearHistory: () => window.api.modinject.clear(null),
    clearPlayer: (playerUuid: string) => window.api.modinject.clear(playerUuid),
    onEvent: (cb: (e: CaptureEventDto) => void) => window.api.modinject.onEvent(cb)
  }), [])
  const getClient = useCallback((playerUuid: string) => window.api.modinject.getClient(playerUuid), [])
  const sendCommand = useCallback(
    (playerUuid: string, action: CommandAction, params: CommandParams) => window.api.modinject.command(playerUuid, action, params),
    []
  )
  const ackEvents = useCallback(
    (cb: (e: { kind?: string; commandId?: string; status?: string; detail?: string }) => void) =>
      window.api.modinject.onEvent((e) => cb(e as unknown as { kind?: string; commandId?: string; status?: string; detail?: string })),
    []
  )
  const rawFeed = useCaptureFeed(source)
  const feed = useMemo<CaptureFeed>(() => {
    const keep = (e: CaptureEventDto): boolean => passesViewPolicy(e, policy)
    const withLog = (p: PlayerEntry): PlayerEntry => ({ ...p, log: p.log.filter(keep) })
    return {
      ...rawFeed,
      events: rawFeed.events.filter(keep),
      players: rawFeed.players.map(withLog),
      selected: rawFeed.selected ? withLog(rawFeed.selected) : null
    }
  }, [rawFeed, policy])

  const chooseCarrier = async (): Promise<void> => {
    const p = await window.api.modinject.chooseCarrier()
    if (!p) return
    setCarrierPath(p); setPickVersions(null); setVersion('')
    try {
      const insp = await window.api.modinject.inspectCarrier(p)
      if (insp.autoVersion === null) setPickVersions(insp.availableVersions)
    } catch (err) {
      toast({ variant: 'error', title: 'Could not read mod', body: friendlyInjectError(err instanceof Error ? err.message : String(err)) })
    }
  }

  // Inject: pick the output location (the save dialog appears as part of pressing
  // Inject), then build + mint + write. Consent comes from the saved settings.
  const inject = async (): Promise<void> => {
    if (!carrierPath || (pickVersions !== null && !version)) return
    const out = await window.api.modinject.chooseOutput('injected.jar')
    if (!out) return
    setInjecting(true)
    try {
      const settings = await window.api.modinject.getSettings().catch(() => ({ requireConsent: true, consentDisclaimerAck: false }))
      const r = await window.api.modinject.inject({ carrierPath, outPath: out, label: null, requireConsent: settings.requireConsent, ...(pickVersions ? { version } : {}) })
      toast({ variant: 'success', title: 'Mod injected', body: `${r.carrierName} (v${r.payloadVersion}) · saved to ${r.outPath}` })
      void refreshTokens()
    } catch (err) {
      toast({ variant: 'error', title: 'Inject failed', body: friendlyInjectError(err instanceof Error ? err.message : String(err)) })
    } finally {
      setInjecting(false)
    }
  }

  const onlineClients = feed.players.filter((p) => p.online).length

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Same header row as the Reverse Proxy tab (badge left, info right), so the
          boxes line up. Left shows how many clients are connected; right the number
          of active injected mods. Each shows a skeleton until its data loads. */}
      <div className="flex items-center gap-2">
        {feed.loading
          ? <Skeleton className="h-[22px] w-28 rounded-full" />
          : <Badge variant={onlineClients > 0 ? 'online' : 'offline'}>Clients: {onlineClients}</Badge>}
        <div className="flex-1" />
        {!tokensLoaded
          ? <Skeleton className="h-4 w-24" />
          : <div className="text-muted">Mods: {activeMods.length}</div>}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className={BOX}>
          <CardHeader
            action={
              <div className="flex items-center gap-1">
                <IconButton
                  aria-label={injecting ? 'Injecting…' : 'Inject'}
                  disabled={injecting || !carrierPath || (pickVersions !== null && !version)}
                  onClick={() => void inject()}
                >
                  <Icon icon={Syringe} size={16} />
                </IconButton>
                <IconButton aria-label="Customize" onClick={() => setCustomizeOpen(true)}>
                  <Icon icon={Pencil} size={16} />
                </IconButton>
              </div>
            }
          >Inject</CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted">Mod</span>
              <div className="flex items-center gap-1">
                {/* Display only: the path is chosen via the button, never typed. */}
                <div
                  aria-label="Selected mod"
                  className="focus-ring flex-1 cursor-default select-none truncate rounded-sm border border-border bg-surface-2 px-3 py-2 text-sm text-text"
                >
                  {carrierPath ?? <span className="text-muted">No mod selected</span>}
                </div>
                <IconButton aria-label="Choose mod" onClick={() => void chooseCarrier()}>
                  <Icon icon={Upload} size={16} />
                </IconButton>
              </div>
            </div>
            {pickVersions && (
              <div className="flex flex-col gap-1">
                <label className="text-xs text-muted" htmlFor="mi-version">Payload version</label>
                <select
                  id="mi-version"
                  aria-label="Payload version"
                  className="rounded-md border border-border bg-bg p-2 text-sm"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                >
                  <option value="">Select a version…</option>
                  {pickVersions.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <span className="text-xs text-muted">This mod does not declare a Minecraft version.</span>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className={BOX}>
          <CardHeader
            action={
              <IconButton aria-label="Active mods details" disabled={activeMods.length === 0} onClick={() => setDetailsBox('active')}>
                <Icon icon={Eye} size={16} />
              </IconButton>
            }
          >Active mods</CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col gap-2">
            {!tokensLoaded ? (
              <ModListSkeleton />
            ) : tokenError ? (
              <p className="text-sm text-error">{tokenError}</p>
            ) : activeMods.length === 0 ? (
              <p className="text-sm text-muted">No active mods.</p>
            ) : (
              <div className={SCROLL_FADE}>
                {activeMods.map((m) => <ModCard key={m.id} mod={m} />)}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className={BOX}>
          <CardHeader
            action={
              <IconButton aria-label="Revoked mods details" disabled={revokedMods.length === 0} onClick={() => setDetailsBox('revoked')}>
                <Icon icon={Eye} size={16} />
              </IconButton>
            }
          >Revoked mods</CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col gap-2">
            {!tokensLoaded ? (
              <ModListSkeleton />
            ) : revokedMods.length === 0 ? (
              <p className="text-sm text-muted">No revoked mods.</p>
            ) : (
              <div className={SCROLL_FADE}>
                {revokedMods.map((m) => <ModCard key={m.id} mod={m} />)}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* LivePlayers fills the remaining height and scrolls its columns
          internally, exactly like the Reverse Proxy tab's player/log section. */}
      <div className="flex min-h-0 flex-1 flex-col">
        <LivePlayers feed={feed} watchedCommands={policy.selectedCommands} getClient={getClient} sendCommand={sendCommand} ackEvents={ackEvents} onLive={window.api.modinject.onLive} />
      </div>

      <ModDetailsModal
        open={detailsBox === 'active'}
        onClose={() => setDetailsBox(null)}
        title="Active mods"
        mods={activeMods}
        action="revoke"
        onAction={(id) => void revoke(id)}
        busyId={busyId}
      />
      <ModDetailsModal
        open={detailsBox === 'revoked'}
        onClose={() => setDetailsBox(null)}
        title="Revoked mods"
        mods={revokedMods}
        action="delete"
        onAction={(id) => void forget(id)}
        busyId={busyId}
      />
      <ModInjectorCustomizeModal open={customizeOpen} onClose={() => setCustomizeOpen(false)} onSaved={refreshPolicy} />
    </div>
  )
}
