import type { InputHTMLAttributes, JSX } from 'react'
import { cn } from './utils'

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  return (
    <input
      className={cn(
        'focus-ring w-full rounded-sm border border-border bg-surface-2 text-text px-3 py-2 text-sm placeholder:text-muted focus-visible:border-primary',
        className
      )}
      {...props}
    />
  )
}
