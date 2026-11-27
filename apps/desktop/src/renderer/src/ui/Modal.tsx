import { useEffect, useRef } from 'react'
import type { JSX, ReactNode } from 'react'
import { X } from 'lucide-react'
import { IconButton } from './Button'
import { Icon } from './Icon'

export function Modal({ open, onClose, title, children, widthClass = 'max-w-lg' }: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** Tailwind max-width for the dialog; defaults to `max-w-lg`. */
  widthClass?: string
}): JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])
  useEffect(() => {
    if (!open) return
    ref.current?.focus()
  }, [open])

  if (!open) return null
  return (
    <div data-testid="modal-scrim" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onMouseDown={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`theme-anim w-full ${widthClass} rounded border border-border bg-surface p-6 shadow-2xl focus:outline-none`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-[.04em] text-muted">{title}</h2>
          <IconButton aria-label="Close" onClick={onClose}><Icon icon={X} size={16} /></IconButton>
        </div>
        {children}
      </div>
    </div>
  )
}
