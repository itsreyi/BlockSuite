import type { JSX } from 'react'
import { NavTab } from '../ui/NavTab'
import { NAV_FEATURES, type FeatureKey } from './features'

export function TopNav({ active, onSelect }: {
  active: FeatureKey
  onSelect: (k: FeatureKey) => void
}): JSX.Element {
  return (
    <nav role="tablist" aria-label="Modules" className="theme-anim flex items-center gap-1 bg-surface px-4 py-2">
      {NAV_FEATURES.map((f) => (
        <NavTab key={f.key} label={f.label} active={active === f.key} onClick={() => onSelect(f.key)} />
      ))}
    </nav>
  )
}
