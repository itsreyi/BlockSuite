import type { JSX, KeyboardEvent } from 'react'
import { cn } from './utils'

// Console tab/menu button (Direction B): an all-caps label. No border, tight
// padding; the active tab is marked by an edge-faded primary underline. Shared by
// the top nav and both modals' section strips.
//
// `id`/`controls` wire the tab to its tabpanel for assistive tech; roving
// `tabIndex` (only the active tab is in the tab order) + `onTabListKeyDown` on the
// parent give arrow-key navigation per the WAI-ARIA tabs pattern.
export function NavTab({ label, active, onClick, id, controls }: {
  label: string
  active: boolean
  onClick: () => void
  id?: string
  controls?: string
}): JSX.Element {
  return (
    <button
      type="button"
      role="tab"
      id={id}
      aria-controls={controls}
      aria-selected={active}
      tabIndex={active ? 0 : -1}
      onClick={onClick}
      className={cn(
        'focus-ring rounded-sm px-3 py-1 text-xs font-bold uppercase tracking-[.04em] transition',
        active
          ? 'bg-[linear-gradient(90deg,transparent,color-mix(in_oklab,var(--primary)_75%,transparent),transparent)] bg-[length:100%_2px] bg-bottom bg-no-repeat text-text'
          : 'text-muted hover:text-text'
      )}
    >
      {label}
    </button>
  )
}

// Arrow-key (and Home/End) roving for a `role="tablist"` container: moves focus
// among its `role="tab"` children. Attach to the tablist's `onKeyDown`.
export function onTabListKeyDown(e: KeyboardEvent<HTMLElement>): void {
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'))
  if (tabs.length === 0) return
  const cur = tabs.indexOf(document.activeElement as HTMLElement)
  let next = cur
  if (e.key === 'ArrowRight') next = cur < 0 ? 0 : (cur + 1) % tabs.length
  else if (e.key === 'ArrowLeft') next = cur < 0 ? tabs.length - 1 : (cur - 1 + tabs.length) % tabs.length
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = tabs.length - 1
  if (next >= 0 && next !== cur) { tabs[next].focus(); e.preventDefault() }
}
