import type { JSX } from 'react'
import { AlertTriangle, CheckCircle, Info, X, XCircle } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { IconButton } from '../ui/Button'
import { cn } from '../ui/utils'
import type { Toast as ToastData, ToastVariant } from '../ui/toast'

const GLYPH: Record<ToastVariant, LucideIcon> = { success: CheckCircle, error: XCircle, warning: AlertTriangle, info: Info }
const BORDER: Record<ToastVariant, string> = { success: 'border-l-success', error: 'border-l-error', warning: 'border-l-warning', info: 'border-l-info' }
const ICON_COLOR: Record<ToastVariant, string> = { success: 'text-success', error: 'text-error', warning: 'text-warning', info: 'text-info' }

export function Toast({ toast, onDismiss }: { toast: ToastData; onDismiss: () => void }): JSX.Element {
  return (
    <div
      data-variant={toast.variant}
      role={toast.variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex w-80 items-start gap-3 rounded border border-border border-l-[3px] bg-surface p-4 shadow-2xl',
        BORDER[toast.variant],
        // Enter: slide in + fade in. Leave: the reverse (duration must match
        // EXIT_MS in the toast provider).
        toast.closing
          ? 'animate-out fade-out slide-out-to-right-4 duration-200 fill-mode-forwards'
          : 'animate-in fade-in slide-in-from-right-4 duration-200'
      )}
    >
      <span className={ICON_COLOR[toast.variant]}><Icon icon={GLYPH[toast.variant]} size={18} /></span>
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-text">{toast.title}</div>
        {toast.body && <div className="text-xs text-muted">{toast.body}</div>}
      </div>
      <IconButton aria-label="Dismiss" onClick={onDismiss}><Icon icon={X} size={16} /></IconButton>
    </div>
  )
}
