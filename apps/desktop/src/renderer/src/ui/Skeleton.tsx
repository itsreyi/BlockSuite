import type { JSX } from 'react'
import { cn } from './utils'

// A shimmering placeholder block used while content loads.
export function Skeleton({ className }: { className?: string }): JSX.Element {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-sm bg-surface-2', className)} />
}
