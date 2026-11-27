import type { JSX } from 'react'
import type { LucideIcon } from 'lucide-react'

// Wraps a lucide icon with the design system's stroke width and default size.
export function Icon({ icon: LucideGlyph, size = 18, className }: {
  icon: LucideIcon
  size?: number
  className?: string
}): JSX.Element {
  return <LucideGlyph size={size} strokeWidth={1.5} className={className} aria-hidden />
}
