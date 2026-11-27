import type { CaptureEventDto } from '@blocksuite2/contracts'

export interface PlayerEntry {
  playerUuid: string
  username: string
  playerIp: string | null
  skin: string | null
  online: boolean
  connectedAt: string | null
  disconnectedAt: string | null
  lastEventAt: string
  log: CaptureEventDto[]
  // Mod Injector only: where the player's client currently is. Reverse Proxy never sets it.
  state: PlayerState | null
}

export type PlayerStateKind = 'menu' | 'singleplayer' | 'multiplayer'
export interface PlayerState {
  kind: PlayerStateKind
  worldName: string | null
  serverHost: string | null
}

function isStateKind(k: string | null): k is PlayerStateKind {
  return k === 'menu' || k === 'singleplayer' || k === 'multiplayer'
}

export interface FeedState {
  players: Record<string, PlayerEntry>
  order: string[]
  events: CaptureEventDto[] // flat chronological log of every event, bounded
}

// Held buffers are bounded but generous: the Mod Injector filters at render time,
// so a narrow filter needs enough history to still show a useful number of matches.
export const LOG_CAP = 500
export const EVENTS_CAP = 1000
export const emptyFeed: FeedState = { players: {}, order: [], events: [] }

function base(event: CaptureEventDto): PlayerEntry {
  return {
    playerUuid: event.playerUuid,
    username: event.username,
    playerIp: event.playerIp,
    skin: event.skin,
    online: false,
    connectedAt: null,
    disconnectedAt: null,
    lastEventAt: event.occurredAt,
    log: [],
    state: null
  }
}

// A live capture event, or a control action. `hydrated` is dispatched after the
// persisted history is replayed on startup: the proxy is offline at that point, so
// nobody is actually connected — mark every replayed player offline (live
// player_connect events will bring the real ones back online).
export type FeedAction = CaptureEventDto | { type: 'hydrated' } | { type: 'clear' } | { type: 'clearPlayer'; playerUuid: string }

export function captureReducer(state: FeedState, action: FeedAction): FeedState {
  if (action.type === 'clear') return emptyFeed
  if (action.type === 'clearPlayer') {
    if (state.players[action.playerUuid] === undefined) return state
    const { [action.playerUuid]: _removed, ...players } = state.players
    return {
      players,
      order: state.order.filter((id) => id !== action.playerUuid),
      events: state.events.filter((e) => e.playerUuid !== action.playerUuid)
    }
  }
  if (action.type === 'hydrated') {
    const players: Record<string, PlayerEntry> = {}
    for (const [id, p] of Object.entries(state.players)) {
      players[id] = p.online ? { ...p, online: false, disconnectedAt: p.disconnectedAt ?? p.lastEventAt } : p
    }
    return { ...state, players }
  }
  const events = [...state.events, action]
  const trimmedEvents = events.length > EVENTS_CAP ? events.slice(events.length - EVENTS_CAP) : events
  const event = action
  const uuid = event.playerUuid
  const existing = state.players[uuid]
  const known = existing !== undefined
  let entry: PlayerEntry

  switch (event.type) {
    case 'player_connect':
      entry = {
        ...(existing ?? base(event)),
        username: event.username,
        playerIp: event.playerIp,
        skin: event.skin,
        online: true,
        connectedAt: event.occurredAt,
        lastEventAt: event.occurredAt
      }
      break
    case 'player_disconnect':
      entry = {
        ...(existing ?? base(event)),
        online: false,
        disconnectedAt: event.occurredAt,
        lastEventAt: event.occurredAt,
        state: null // a closed client has no location
      }
      break
    case 'chat':
    case 'command':
    case 'state': {
      const from = existing ?? { ...base(event), online: true }
      const log = [...from.log, event]
      entry = {
        ...from,
        log: log.length > LOG_CAP ? log.slice(log.length - LOG_CAP) : log,
        lastEventAt: event.occurredAt
      }
      // online is driven only by player_connect/player_disconnect; an unknown kind leaves state as is.
      if (event.type === 'state' && isStateKind(event.locationKind)) {
        entry.state = { kind: event.locationKind, worldName: event.worldName, serverHost: event.serverHost }
      }
      break
    }
    default:
      return state
  }

  return {
    players: { ...state.players, [uuid]: entry },
    order: known ? state.order : [...state.order, uuid],
    events: trimmedEvents
  }
}

export function orderedPlayers(state: FeedState): PlayerEntry[] {
  return state.order
    .map((id) => state.players[id])
    .filter((p): p is PlayerEntry => p !== undefined)
    .sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1
      if (a.lastEventAt > b.lastEventAt) return -1
      if (a.lastEventAt < b.lastEventAt) return 1
      return 0
    })
}

export function logPreview(player: PlayerEntry): string | null {
  const last = player.log[player.log.length - 1]
  if (!last) return null
  if (last.type === 'chat') return last.message ?? ''
  if (last.type === 'command') return last.command ?? ''
  return null
}
