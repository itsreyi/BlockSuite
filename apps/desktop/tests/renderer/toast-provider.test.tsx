import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import type { JSX } from 'react'
import { ToastProvider, useToast, useToastContext } from '../../src/renderer/src/ui/toast'

function Harness(): JSX.Element {
  const { toast, dismiss } = useToast()
  const { toasts, pauseAll, resumeAll } = useToastContext()
  return (
    <div>
      <button onClick={() => toast({ variant: 'success', title: 'Saved' })}>add</button>
      <button onClick={() => toast({ variant: 'error', title: 'Boom' })}>add-error</button>
      <button onClick={() => dismiss(toasts[0]?.id)}>dismiss</button>
      <button onClick={pauseAll}>pause</button>
      <button onClick={resumeAll}>resume</button>
      <span data-testid="count">{toasts.length}</span>
    </div>
  )
}

describe('ToastProvider', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('adds and dismisses toasts', () => {
    render(<ToastProvider><Harness /></ToastProvider>)
    act(() => { screen.getByText('add').click() })
    expect(screen.getByTestId('count').textContent).toBe('1')
    act(() => { screen.getByText('dismiss').click() })
    // Leaving: stays mounted through its exit animation, removed after EXIT_MS.
    expect(screen.getByTestId('count').textContent).toBe('1')
    act(() => { vi.advanceTimersByTime(200) })
    expect(screen.getByTestId('count').textContent).toBe('0')
  })

  it('auto-dismisses after 4s (default) and 6s (error)', () => {
    render(<ToastProvider><Harness /></ToastProvider>)
    act(() => { screen.getByText('add').click() })
    act(() => { vi.advanceTimersByTime(3999) })
    expect(screen.getByTestId('count').textContent).toBe('1')
    // At the timeout the toast starts its exit; it is gone EXIT_MS later.
    act(() => { vi.advanceTimersByTime(1 + 200) })
    expect(screen.getByTestId('count').textContent).toBe('0')
    act(() => { screen.getByText('add-error').click() })
    act(() => { vi.advanceTimersByTime(4000) })
    expect(screen.getByTestId('count').textContent).toBe('1') // error still up at 4s
    act(() => { vi.advanceTimersByTime(2000 + 200) })
    expect(screen.getByTestId('count').textContent).toBe('0')
  })

  it('pause-on-hover stops the timer until resumed', () => {
    render(<ToastProvider><Harness /></ToastProvider>)
    act(() => { screen.getByText('add').click() })
    act(() => { screen.getByText('pause').click() })
    act(() => { vi.advanceTimersByTime(10000) })
    expect(screen.getByTestId('count').textContent).toBe('1') // paused: still up
    act(() => { screen.getByText('resume').click() })
    act(() => { vi.advanceTimersByTime(4000 + 200) })
    expect(screen.getByTestId('count').textContent).toBe('0')
  })

  it('useToast throws outside a provider', () => {
    function Bad(): JSX.Element { useToast(); return <div /> }
    expect(() => render(<Bad />)).toThrow(/ToastProvider/)
  })
})
