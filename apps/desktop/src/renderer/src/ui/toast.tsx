import { createContext, useCallback, useContext, useEffect, useReducer, useRef } from 'react'
import type { JSX, ReactNode } from 'react'

export type ToastVariant = 'success' | 'error' | 'warning' | 'info'
export interface ToastInput { variant: ToastVariant; title: string; body?: string }
// `closing` marks a toast mid-exit: it stays mounted (playing its leave
// animation) until EXIT_MS later, when it is actually removed.
export interface Toast extends ToastInput { id: string; closing?: boolean }

const DURATION: Record<ToastVariant, number> = { success: 4000, info: 4000, warning: 4000, error: 6000 }
// Must match the leave-animation duration on the Toast component.
const EXIT_MS = 200

type Action = { type: 'add'; toast: Toast } | { type: 'close'; id: string } | { type: 'remove'; id: string }
function reducer(state: Toast[], a: Action): Toast[] {
  if (a.type === 'add') return [a.toast, ...state] // newest first
  if (a.type === 'close') return state.map((t) => (t.id === a.id ? { ...t, closing: true } : t))
  return state.filter((t) => t.id !== a.id)
}

interface Ctx {
  toasts: Toast[]
  toast: (t: ToastInput) => string
  dismiss: (id: string) => void
  pauseAll: () => void
  resumeAll: () => void
}
const ToastContext = createContext<Ctx | null>(null)

let seq = 0
function nextId(): string { seq += 1; return `toast-${seq}` }

type Timer = { handle: ReturnType<typeof setTimeout>; remaining: number; startedAt: number }

export function ToastProvider({ children }: { children: ReactNode }): JSX.Element {
  const [toasts, dispatch] = useReducer(reducer, [])
  const timers = useRef(new Map<string, Timer>())
  const closing = useRef(new Set<string>())

  // Fully remove a toast once its leave animation has played.
  const remove = useCallback((id: string) => {
    const t = timers.current.get(id)
    if (t) { clearTimeout(t.handle); timers.current.delete(id) }
    closing.current.delete(id)
    dispatch({ type: 'remove', id })
  }, [])

  // Dismiss = start the leave animation, then remove when it finishes. Both the
  // close button and the auto-timeout call this, so every toast animates out.
  const dismiss = useCallback((id: string) => {
    if (!id || closing.current.has(id)) return
    closing.current.add(id)
    const t = timers.current.get(id)
    if (t) clearTimeout(t.handle)
    dispatch({ type: 'close', id })
    const handle = setTimeout(() => remove(id), EXIT_MS)
    timers.current.set(id, { handle, remaining: EXIT_MS, startedAt: Date.now() })
  }, [remove])

  const toast = useCallback((input: ToastInput): string => {
    const id = nextId()
    dispatch({ type: 'add', toast: { ...input, id } })
    const ms = DURATION[input.variant]
    const handle = setTimeout(() => dismiss(id), ms)
    timers.current.set(id, { handle, remaining: ms, startedAt: Date.now() })
    return id
  }, [dismiss])

  const pauseAll = useCallback(() => {
    for (const [id, t] of timers.current) {
      clearTimeout(t.handle)
      const remaining = Math.max(0, t.remaining - (Date.now() - t.startedAt))
      timers.current.set(id, { ...t, remaining })
    }
  }, [])

  const resumeAll = useCallback(() => {
    for (const [id, t] of timers.current) {
      // A paused toast mid-exit resumes toward removal, not another dismiss.
      const fire = closing.current.has(id) ? remove : dismiss
      const handle = setTimeout(() => fire(id), t.remaining)
      timers.current.set(id, { handle, remaining: t.remaining, startedAt: Date.now() })
    }
  }, [dismiss, remove])

  useEffect(() => () => {
    for (const t of timers.current.values()) clearTimeout(t.handle)
    timers.current.clear()
  }, [])

  return <ToastContext.Provider value={{ toasts, toast, dismiss, pauseAll, resumeAll }}>{children}</ToastContext.Provider>
}

export function useToastContext(): Ctx {
  const c = useContext(ToastContext)
  if (!c) throw new Error('useToast must be used within a ToastProvider')
  return c
}

export function useToast(): { toast: (t: ToastInput) => string; dismiss: (id: string) => void } {
  const { toast, dismiss } = useToastContext()
  return { toast, dismiss }
}
