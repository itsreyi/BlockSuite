import { useEffect } from 'react'
import type { JSX } from 'react'
import { useToastContext } from '../ui/toast'
import { Toast } from './Toast'

const MAX_VISIBLE = 3

export function ToastViewport(): JSX.Element | null {
  const { toasts, dismiss, pauseAll, resumeAll } = useToastContext()

  useEffect(() => {
    if (toasts.length === 0) return
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') dismiss(toasts[0].id) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [toasts, dismiss])

  if (toasts.length === 0) return null
  const visible = toasts.slice(0, MAX_VISIBLE)
  const overflow = toasts.length - visible.length

  return (
    <div
      // Top-right, but dropped to the nav-bar line so toasts sit UNDER the
      // account button instead of covering it / its dropdown. Newest on top.
      className="theme-anim fixed right-6 top-20 z-50 flex flex-col gap-2"
      aria-live="polite"
      onPointerEnter={pauseAll}
      onPointerLeave={resumeAll}
    >
      {visible.map((t) => <Toast key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />)}
      {overflow > 0 && (
        <div className="self-end rounded-full border border-border bg-surface-2 px-3 py-1 text-xs text-muted">+{overflow} more</div>
      )}
    </div>
  )
}
