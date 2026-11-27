// One styled run of the server MOTD, decoded from legacy § codes and/or chat
// components, so the renderer can paint it exactly as Minecraft's server list does.
export interface MotdRun {
  text: string
  color?: string // '#rrggbb'
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strikethrough?: boolean
  obfuscated?: boolean
}

export interface DestinationStatus {
  reachable: boolean
  latencyMs: number | null
  motd: string | null
  motdRuns: MotdRun[] | null // styled MOTD (empty/absent when unreachable)
  playersOnline: number | null
  playersMax: number | null
  favicon: string | null // "data:image/png;base64,..." or null
  version: string | null
  error: string | null    // populated when !reachable
  /** Why it is unreachable, for diagnostics. */
  errorKind?: 'dns' | 'refused' | 'timeout' | 'unreachable' | 'not-minecraft' | 'closed' | null
  /** Protocol number the server reports (selects the login probe format). */
  protocol?: number | null
  /** Forge/NeoForge server (status JSON carries forgeData/modinfo). */
  modded?: boolean
}
