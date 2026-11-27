import { useEffect, useReducer, useState } from 'react'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import { captureReducer, emptyFeed, orderedPlayers, type FeedAction, type PlayerEntry } from './model'

export interface CaptureFeed {
  players: PlayerEntry[]
  selected: PlayerEntry | null
  select: (playerUuid: string | null) => void
  clear: () => void
  // Present only for a source that can clear one player (Mod Injector).
  clearPlayer?: (playerUuid: string) => void
  loading: boolean
  events: CaptureEventDto[]
}

// A capture feed's data source: replay history, then subscribe to live events.
// The Reverse Proxy tab uses `window.api.capture` (the default); the Mod Injector
// tab passes `window.api.modinject` (history from the server, no clearHistory).
export interface CaptureSource {
  getHistory: () => Promise<CaptureEventDto[]>
  onEvent: (cb: (e: CaptureEventDto) => void) => () => void
  clearHistory?: () => Promise<void> | void
  // Optional: players whose connection is open RIGHT NOW (Mod Injector only).
  // Seeded as synthetic player_connect events AFTER the history hydrate, which
  // would otherwise clear their online flags.
  // Optional: drop one player's persisted history (Mod Injector only).
  clearPlayer?: (playerUuid: string) => Promise<void> | void
  getPresence?: () => Promise<Array<{ playerUuid: string; username: string; playerIp: string | null; skin: string | null }>>
}

// Marks every player currently online (per the source's presence) as online via a
// synthetic player_connect. Used after the history hydrate and after a clear, both
// of which would otherwise leave a connected player offline / missing. A source
// without getPresence (Reverse Proxy) is a no-op. `only` restricts it to one uuid.
async function seedPresence(
  src: CaptureSource, dispatch: (a: FeedAction) => void, isStale: () => boolean, only?: string
): Promise<void> {
  if (isStale() || !src.getPresence) return
  try {
    const online = await src.getPresence()
    if (isStale()) return
    for (const p of online) {
      if (only !== undefined && p.playerUuid !== only) continue
      dispatch({
        type: 'player_connect', playerUuid: p.playerUuid, username: p.username,
        message: null, command: null, focused: null,
        occurredAt: new Date().toISOString(), module: 'mod-injector',
        playerIp: p.playerIp, skin: p.skin, serverHost: null, sessionMillis: null, locationKind: null, worldName: null
      })
    }
  } catch { /* presence is best effort */ }
}

// Runs a source call that may be missing/throw synchronously (a stale preload) as a promise.
function safely(fn: () => Promise<void> | void): Promise<void> {
  try { return Promise.resolve(fn()) } catch (err) { return Promise.reject(err) }
}

export function useCaptureFeed(source?: CaptureSource): CaptureFeed {
  const [state, dispatch] = useReducer(captureReducer, emptyFeed)
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const src: CaptureSource = source ?? window.api.capture

  useEffect(() => {
    let cancelled = false
    let unsubscribe = (): void => {}
    // Reset on mount and whenever the source object changes, so state from a
    // previous source never lingers. Both current callers pass a stable source
    // (Reverse Proxy: the default; Mod Injector: an unfiltered memo with [] deps),
    // so in practice this runs once per mount.
    dispatch({ type: 'clear' })
    setLoading(true)
    // Replay the persisted history first, then subscribe to live events — so the
    // log keeps chronological order and no event is counted twice (live events
    // that arrive after the snapshot are new).
    const subscribe = (): void => {
      if (!cancelled) unsubscribe = src.onEvent((e: CaptureEventDto) => dispatch(e))
    }
    void src.getHistory()
      .then((events) => {
        if (cancelled) return
        for (const e of events) dispatch(e)
        // Nobody replayed from history is necessarily still connected right now —
        // clear their online flags (the proxy is offline after a restart; the mod
        // feed likewise cannot assert liveness from history alone).
        dispatch({ type: 'hydrated' })
      })
      .catch(() => { /* start empty */ })
      .then(() => seedPresence(src, dispatch, () => cancelled))
      .finally(() => { subscribe(); if (!cancelled) setLoading(false) })
    return () => { cancelled = true; unsubscribe() }
  }, [src])

  const clear = (): void => {
    // Clear the UI first so it always works even if the persisted store can't be
    // reached (or the preload predates clearHistory in a stale dev build).
    dispatch({ type: 'clear' })
    setSelectedUuid(null)
    // A Mod Injector clear must not make a connected player vanish: once the server
    // watermark is set, re-seed whoever is online (empty log). No-op for Reverse Proxy.
    void safely(() => src.clearHistory?.())
      .catch(() => { /* best effort */ })
      .then(() => seedPresence(src, dispatch, () => false))
  }

  const clearPlayer = (playerUuid: string): void => {
    dispatch({ type: 'clearPlayer', playerUuid })
    if (selectedUuid === playerUuid) setSelectedUuid(null)
    void safely(() => src.clearPlayer?.(playerUuid))
      .catch(() => { /* best effort */ })
      .then(() => seedPresence(src, dispatch, () => false, playerUuid))
  }

  const players = orderedPlayers(state)
  const selected = selectedUuid !== null ? state.players[selectedUuid] ?? null : null
  return { players, selected, select: setSelectedUuid, clear, ...(src.clearPlayer ? { clearPlayer } : {}), loading, events: state.events }
}
