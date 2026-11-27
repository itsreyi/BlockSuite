import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import type { JSX } from 'react'
import { ToastProvider, useToast } from '../../src/renderer/src/ui/toast'
import { ToastViewport } from '../../src/renderer/src/components/ToastViewport'

function Rig({ n }: { n: number }): JSX.Element {
  const { toast } = useToast()
  return <button onClick={() => { for (let i = 0; i < n; i++) toast({ variant: i === 0 ? 'error' : 'info', title: `T${i}` }) }}>go</button>
}

function setup(n: number) {
  render(<ToastProvider><Rig n={n} /><ToastViewport /></ToastProvider>)
  act(() => { screen.getByText('go').click() })
}

describe('ToastViewport', () => {
  it('renders at most 3 toasts and a "+N more" chip', () => {
    setup(5)
    // 5 added; 3 visible + "+2 more"
    expect(screen.getAllByText(/^T\d$/).length).toBe(3)
    expect(screen.getByText(/\+2 more/)).toBeTruthy()
  })
  it('an error toast has role=alert, others role=status', () => {
    setup(2)
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getAllByRole('status').length).toBeGreaterThanOrEqual(1)
  })
  it('close button dismisses a toast', async () => {
    setup(1)
    expect(screen.getByText('T0')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }))
    // Removed after the exit animation (EXIT_MS).
    await waitFor(() => expect(screen.queryByText('T0')).toBeNull())
  })
  it('Escape dismisses the newest toast', async () => {
    setup(2)
    // newest is T1 (added last, prepended) -> Escape removes it
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByText('T1')).toBeNull())
    expect(screen.getByText('T0')).toBeTruthy()
  })
})
