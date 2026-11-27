import { cva, type VariantProps } from 'class-variance-authority'
import type { HTMLAttributes, JSX } from 'react'
import { cn } from './utils'

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold',
  {
    variants: {
      variant: {
        online: 'bg-surface-2 text-success border-success/45',
        offline: 'bg-surface-2 text-muted border-border',
        success: 'bg-surface-2 text-success border-success/45',
        error: 'bg-surface-2 text-error border-error/45',
        warning: 'bg-surface-2 text-warning border-warning/45',
        info: 'bg-surface-2 text-info border-info/45'
      }
    },
    defaultVariants: { variant: 'online' }
  }
)

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>

export function Badge({ className, variant, ...props }: BadgeProps): JSX.Element {
  return <span data-variant={variant ?? 'online'} className={cn(badgeVariants({ variant }), className)} {...props} />
}
