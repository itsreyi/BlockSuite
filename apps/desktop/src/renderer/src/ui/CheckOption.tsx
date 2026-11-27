import type { JSX, ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Icon } from './Icon'

// A themed radio/checkbox: a squircle box that shows a check when selected. The
// real input stays (sr-only) for accessibility + labelling. Shared by both
// Customize modals so their option rows look identical.
export function CheckOption({ type, name, checked, onChange, children }: {
  type: 'radio' | 'checkbox'
  name?: string
  checked: boolean
  onChange: () => void
  children: ReactNode
}): JSX.Element {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-text">
      <input type={type} name={name} checked={checked} onChange={onChange} className="peer sr-only" />
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md border border-border bg-surface-2 text-transparent peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-ink peer-focus-visible:border-primary">
        <Icon icon={Check} size={13} />
      </span>
      {children}
    </label>
  )
}
