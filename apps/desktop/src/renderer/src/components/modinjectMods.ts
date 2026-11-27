import type { ModinjectTokenSummary } from '@blocksuite2/contracts'
import type { InjectLog } from '../../../shared/modinjectInjectLog'

// A server token merged with the local inject record (name/version/icon), ready
// to render as a card. `known` is false for tokens with no local record (e.g.
// injected on another machine), the card then falls back to label + date.
export interface MergedMod {
  id: string
  name: string
  version: string | null
  label: string | null
  iconDataUri: string | null
  wildcard: string
  createdAt: string
  revokedAt: string | null
  known: boolean
}

function toMerged(t: ModinjectTokenSummary, log: InjectLog): MergedMod {
  const meta = log.records[t.id]
  return {
    id: t.id,
    name: meta?.name || t.label || 'Unknown mod',
    version: meta?.version ?? null,
    label: t.label,
    iconDataUri: meta?.iconDataUri ?? null,
    wildcard: t.wildcard,
    createdAt: t.createdAt,
    revokedAt: t.revokedAt,
    known: meta !== undefined
  }
}

// Split the owner's tokens into active and revoked cards, newest first, dropping
// any the owner has "deleted from memory" locally (hidden).
export function partitionMods(
  tokens: ModinjectTokenSummary[], log: InjectLog
): { active: MergedMod[]; revoked: MergedMod[] } {
  const hidden = new Set(log.hidden)
  const visible = tokens.filter((t) => !hidden.has(t.id)).map((t) => toMerged(t, log))
  const active = visible.filter((m) => !m.revokedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const revoked = visible.filter((m) => m.revokedAt)
    .sort((a, b) => (b.revokedAt ?? '').localeCompare(a.revokedAt ?? ''))
  return { active, revoked }
}
