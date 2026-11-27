import type { JSX } from 'react'
import { Package } from 'lucide-react'
import { Icon } from '../ui/Icon'
import type { MergedMod } from './modinjectMods'

// One mod card: icon + name + version + label. Display only — the actions
// (revoke / delete-from-memory) and the full details live in the eye modal
// opened from the box header.
export function ModCard({ mod }: { mod: MergedMod }): JSX.Element {
  return (
    <div data-testid="mod-card" className="flex items-center gap-3 rounded-md border border-border bg-bg p-3">
      {mod.iconDataUri
        ? <img src={mod.iconDataUri} alt="" className="h-8 w-8 shrink-0 rounded" />
        : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-surface-2 text-muted"><Icon icon={Package} size={16} /></span>}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{mod.name}</span>
        <span className="truncate text-xs text-muted">
          {mod.version ? `v${mod.version}` : 'version unknown'}{mod.label ? ` · ${mod.label}` : ''}
        </span>
      </div>
    </div>
  )
}
