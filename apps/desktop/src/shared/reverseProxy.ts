import type { Diagnosis } from './diagnostics'

export type ForwardingMode = 'none' | 'legacy' | 'modern'

export interface ReverseProxyConfig {
  destinationHost: string
  destinationPort: number
  forwardingMode: ForwardingMode
  /** Present only for modes that require it (legacy/modern). Encrypted at rest. */
  forwardingSecret: string | null
  /** Velocity online-mode (premium auth). Defaults to true when unset. */
  onlineMode?: boolean
  /** Custom MOTD; Velocity default is kept when empty/unset. */
  motd?: string
  /** Custom show-max-players; Velocity default is kept when unset or < 1. */
  maxPlayers?: number
  /** Enable ViaVersion + ViaBackwards for cross-version client compatibility. */
  viaEnabled?: boolean
  /** Custom server icon as a data:image/png;base64,... URI (written to server-icon.png). */
  iconDataUri?: string
  /** Custom online-player count shown on the ping; real count when unset. */
  onlinePlayers?: number
  /** Disconnect message shown to a player kicked from the Actions tab. */
  kickMessage?: string
  /** When true, only usernames in `whitelist` may connect. */
  whitelistEnabled?: boolean
  /** Allowed usernames (case-insensitive) when the whitelist is enabled. */
  whitelist?: string[]
  /** Disconnect message shown to a non-whitelisted player. */
  whitelistMessage?: string
}

/** Shown to a kicked player when no custom kick message is configured. */
export const DEFAULT_KICK_MESSAGE = 'You were kicked.'

/** Shown to a non-whitelisted player when no custom message is configured. */
export const DEFAULT_WHITELIST_MESSAGE = 'You are not whitelisted on this server.'

export type ReverseProxyState = 'offline' | 'starting' | 'online' | 'error'

export interface ReverseProxyStatus {
  state: ReverseProxyState
  /** Human-readable detail for the UI: why it stopped, or what it is retrying. */
  message?: string
  /** Classified reason with explanation and fix (see shared/diagnostics). */
  diagnosis?: Diagnosis
}

/** Modes whose forwarding requires a shared secret set on the destination too. */
export function forwardingNeedsSecret(mode: ForwardingMode): boolean {
  return mode === 'legacy' || mode === 'modern'
}
