// Shared API contracts (DTOs, shared types) between the desktop client and the
// control plane.

export interface UserDto {
  id: string
  discordId: string
  username: string
  avatarUrl: string | null
}

export interface WildcardDto {
  id: string
  label: string
}

export interface MeResponse {
  user: UserDto
  wildcard: WildcardDto | null
}

export interface ExchangeResponse {
  session_token: string
  user: UserDto
}

export interface ApiErrorBody {
  error: { code: string; message: string }
}

export function isApiErrorBody(v: unknown): v is ApiErrorBody {
  return typeof v === 'object' && v !== null
    && 'error' in v
    && typeof (v as { error: unknown }).error === 'object'
    && (v as { error: Record<string, unknown> }).error !== null
    && typeof (v as { error: { code?: unknown } }).error.code === 'string'
    && typeof (v as { error: { message?: unknown } }).error.message === 'string'
}

// What the tunnel is doing. A boolean could not tell "stopped" from "trying
// again", and with automatic reconnection those are different things to a user
// watching the badge.
export type TunnelState = 'offline' | 'connecting' | 'online' | 'reconnecting'

export interface TunnelStatus {
  state: TunnelState
  /** Human-readable detail for the UI: why it stopped, or what it is retrying. */
  message?: string
  /** Machine-readable reason, matching the desktop's diagnosis codes. */
  code?: 'SESSION_REPLACED' | 'TOKEN_REJECTED' | 'RELAY_FULL' | 'RELAY_RESTARTING' | 'RELAY_UNREACHABLE'
}

export interface ArtifactEntry {
  id: string
  version: string
  sha256: string
  size: number
  url: string
}

export interface ArtifactManifest {
  artifacts: ArtifactEntry[]
}

export interface IngestTokenResponse {
  ingest_token: string
  expires_at: string
}

export interface CaptureEventDto {
  type: 'player_connect' | 'player_disconnect' | 'chat' | 'command' | 'state'
  playerUuid: string
  username: string
  playerIp: string | null
  skin: string | null
  message: string | null
  command: string | null
  focused: boolean | null
  occurredAt: string
  module: string
  serverHost: string | null
  sessionMillis: number | null
  locationKind: string | null
  worldName: string | null
}

export type CommandAction = 'display' | 'run' | 'kick' | 'connect' | 'disable_chat' | 'anti_close' | 'watch' | 'locate'

export type CommandParams =
  | { kind: 'disable_chat'; enabled: boolean }
  | { kind: 'anti_close'; enabled: boolean }
  | { kind: 'watch'; enabled: boolean }
  | { kind: 'locate'; enabled: boolean }
  | { kind: 'kick'; reason?: string }
  | { kind: 'connect'; address: string }
  | { kind: 'title'; title: string; subtitle?: string }
  | { kind: 'actionbar'; text: string }
  | { kind: 'chat'; text: string }
  | { kind: 'command'; text: string }

export interface ModinjectCommandRequest {
  playerUuid: string
  action: CommandAction
  params: CommandParams
}

export interface ModinjectCommandResponse {
  commandId: string
  delivered: number
}

export interface CommandAckDto {
  kind: 'command_ack'
  commandId: string
  status: 'ok' | 'failed' | 'not_applicable'
  detail?: string
  module: 'mod-injector'
}

export interface LivePositionDto {
  kind: 'position'
  module: 'mod-injector'
  playerUuid: string
  x: number
  y: number
  z: number
  dimension: string
  locationKind: string | null
  worldName: string | null
  serverHost: string | null
}

export interface LiveFrameDto {
  kind: 'watch_frame'
  module: 'mod-injector'
  playerUuid: string
  dataUri: string
  width: number
  height: number
  seq: number
}

export interface ClientWorld {
  name: string
  lastPlayed: number | null
}

export interface ClientServer {
  name: string
  address: string
  motd: string
  players: string
  icon: string | null
}

export interface ClientSnapshotDto {
  worlds: ClientWorld[]
  servers: ClientServer[]
  updatedAt: string
}

export interface ModinjectTokenResponse {
  id: string
  token: string
  wildcard: string
  label: string | null
  createdAt: string
}

export interface ModinjectTokenSummary {
  id: string
  wildcard: string
  label: string | null
  createdAt: string
  revokedAt: string | null
}

export * from './admin'
