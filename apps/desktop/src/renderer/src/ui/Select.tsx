import type { JSX, SelectHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from './utils'
import { Icon } from './Icon'

// Native select, token-styled with a custom chevron and no OS appearance so the
// closed control matches the app's inputs. (A Radix custom listbox is deferred
// until a screen needs richer option rendering.)
export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>): JSX.Element {
  return (
    <div className="relative">
      <select
        className={cn(
          'focus-ring w-full appearance-none rounded-sm border border-border bg-surface-2 px-3 py-2 pr-9 text-sm text-text focus-visible:border-primary',
          className
        )}
        {...props}
      />
      <span aria-hidden className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted">
        <Icon icon={ChevronDown} size={16} />
      </span>
    </div>
  )
}
