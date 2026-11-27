import { cva, type VariantProps } from 'class-variance-authority'
import type { ButtonHTMLAttributes, JSX } from 'react'
import { cn } from './utils'

const buttonVariants = cva(
  'focus-ring inline-flex items-center justify-center gap-2 font-semibold rounded-sm border border-transparent cursor-pointer transition active:translate-y-px disabled:opacity-50 disabled:cursor-not-allowed',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-ink hover:brightness-110',
        ghost: 'bg-surface-2 text-text border-border hover:border-secondary',
        danger: 'bg-error text-white hover:brightness-110'
      },
      size: { sm: 'h-8 px-3 text-sm', md: 'h-9 px-4 text-sm' }
    },
    defaultVariants: { variant: 'primary', size: 'md' }
  }
)

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>

export function Button({ className, variant, size, ...props }: ButtonProps): JSX.Element {
  return (
    <button
      data-variant={variant ?? 'primary'}
      data-size={size ?? 'md'}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
}

export function IconButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  return (
    <button
      className={cn(
        'focus-ring inline-grid place-items-center h-8 w-8 rounded-sm bg-surface-2 text-text border border-border hover:border-secondary cursor-pointer transition active:translate-y-px disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
}
