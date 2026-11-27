// A local, per-machine record of injects the owner performed on THIS computer.
// The server token list (ModinjectTokenSummary) is the source of truth for which
// tokens exist and whether they are revoked; it does NOT know the carrier mod's
// name, version or icon. We capture those at inject time and merge them by
// tokenId for display. Tokens injected on another machine simply have no local
// record (the card falls back to label + date).

export interface InjectLogEntry {
  tokenId: string
  /** Carrier mod name (from its fabric.mod.json). */
  name: string
  /** Payload (Minecraft) version used for this inject. */
  version: string
  /** Owner label given at inject, if any. */
  label: string | null
  /** Carrier icon as a data URI, or null. */
  iconDataUri: string | null
  /** ISO timestamp of the inject. */
  injectedAt: string
}

export interface InjectLog {
  /** Keyed by tokenId. */
  records: Record<string, InjectLogEntry>
  /** Token ids the owner has "deleted from memory" locally (hidden from the UI). */
  hidden: string[]
}

export const EMPTY_INJECT_LOG: InjectLog = { records: {}, hidden: [] }
