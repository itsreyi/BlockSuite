import type { HTMLAttributes, JSX, ReactNode } from 'react'
import { cn } from './utils'

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>): JSX.Element {
  return <div className={cn('bg-surface border border-border rounded p-6', className)} {...props} />
}

export function CardHeader({ action, className, children }: {
  action?: ReactNode
  className?: string
  children: ReactNode
}): JSX.Element {
  return (
    <div className={cn('flex items-center justify-between mb-4', className)}>
      <h2 className="text-xs font-bold uppercase tracking-[.04em] text-muted">{children}</h2>
      {action ? <div>{action}</div> : null}
    </div>
  )
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>): JSX.Element {
  return <div className={cn(className)} {...props} />
}
