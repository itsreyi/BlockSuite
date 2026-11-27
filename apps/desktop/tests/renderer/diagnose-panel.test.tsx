import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { DiagnosePanel } from '../../src/renderer/src/components/DiagnosePanel'
import { diagnosis } from '../../src/shared/diagnostics'

const result = {
  verdict: 'error' as const,
  steps: [
    { id: 'local' as const, status: 'ok' as const, diagnoses: [] },
    { id: 'dns' as const, status: 'ok' as const, diagnoses: [] },
    { id: 'connect' as const, status: 'ok' as const, diagnoses: [] },
    { id: 'minecraft' as const, status: 'ok' as const, diagnoses: [] },
    { id: 'login' as const, status: 'error' as const, diagnoses: [diagnosis('SERVER_ONLINE_MODE')] }
  ]
}

describe('DiagnosePanel', () => {
  it('runs the diagnosis and shows each step with the failing explanation', async () => {
    ;(window as any).api = { diagnose: { run: vi.fn().mockResolvedValue(result), copyReport: vi.fn() } }
    render(<DiagnosePanel open mode="inspect" onClose={() => {}} />)
    expect(await screen.findByText('Login check')).toBeInTheDocument()
    expect(screen.getByText('Your server is in online mode')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /go online anyway/i })).toBeNull()
  })
  it('gate mode offers Go online anyway', async () => {
    ;(window as any).api = { diagnose: { run: vi.fn().mockResolvedValue(result), copyReport: vi.fn() } }
    const onGoAnyway = vi.fn()
    render(<DiagnosePanel open mode="gate" onClose={() => {}} onGoAnyway={onGoAnyway} />)
    fireEvent.click(await screen.findByRole('button', { name: /go online anyway/i }))
    expect(onGoAnyway).toHaveBeenCalled()
  })
})

describe('DiagnosePanel minor fixes', () => {
  it('offers Fix for a setting the user can change and calls onFix', async () => {
    const onFix = vi.fn()
    ;(window as any).api = { diagnose: { run: vi.fn(), copyReport: vi.fn() } }
    const r = { verdict: 'error' as const, steps: [{ id: 'login' as const, status: 'error' as const, diagnoses: [diagnosis('NEEDS_MODERN_FORWARDING')] }] }
    render(<DiagnosePanel open mode="gate" initial={r} onClose={() => {}} onFix={onFix} />)
    fireEvent.click(await screen.findByRole('button', { name: /^fix$/i }))
    expect(onFix).toHaveBeenCalled()
  })
  it('does not offer Fix for a server-side problem', async () => {
    ;(window as any).api = { diagnose: { run: vi.fn(), copyReport: vi.fn() } }
    const r = { verdict: 'error' as const, steps: [{ id: 'login' as const, status: 'error' as const, diagnoses: [diagnosis('SERVER_ONLINE_MODE')] }] }
    render(<DiagnosePanel open mode="gate" initial={r} onClose={() => {}} onFix={vi.fn()} />)
    await screen.findByText('Your server is in online mode')
    expect(screen.queryByRole('button', { name: /^fix$/i })).toBeNull()
  })
  it('does not show the previous result when reopened', async () => {
    const run = vi.fn()
      .mockResolvedValueOnce(result)
      .mockImplementationOnce(() => new Promise(() => {}))
    ;(window as any).api = { diagnose: { run, copyReport: vi.fn() } }
    const { rerender } = render(<DiagnosePanel open mode="inspect" onClose={() => {}} />)
    await screen.findByText('Your server is in online mode')
    rerender(<DiagnosePanel open={false} mode="inspect" onClose={() => {}} />)
    rerender(<DiagnosePanel open mode="inspect" onClose={() => {}} />)
    expect(screen.queryByText('Your server is in online mode')).toBeNull()
  })
})

describe('DiagnosePanel layout (like Customize)', () => {
  it('scrolls the steps inside a fixed-height body with the scrollbar hidden', async () => {
    ;(window as any).api = { diagnose: { run: vi.fn().mockResolvedValue(result), copyReport: vi.fn() } }
    render(<DiagnosePanel open mode="inspect" onClose={() => {}} />)
    await screen.findByText('Login check')
    const body = screen.getByTestId('diagnose-body')
    expect(body.className).toContain('h-[380px]')
    expect(body.className).toContain('overflow-y-auto')
    expect(body.className).toContain('no-scrollbar')
  })
  it('keeps the actions outside the scrolling body', async () => {
    ;(window as any).api = { diagnose: { run: vi.fn().mockResolvedValue(result), copyReport: vi.fn() } }
    render(<DiagnosePanel open mode="inspect" onClose={() => {}} />)
    await screen.findByText('Login check')
    // The modal's own X is also named "Close"; check every Close and Run again.
    const body = screen.getByTestId('diagnose-body')
    for (const b of [...screen.getAllByRole('button', { name: /^close$/i }), screen.getByRole('button', { name: /run again/i })]) {
      expect(body.contains(b)).toBe(false)
    }
  })
  it('Run again re-runs the check in inspect mode', async () => {
    const run = vi.fn().mockResolvedValue(result)
    ;(window as any).api = { diagnose: { run, copyReport: vi.fn() } }
    render(<DiagnosePanel open mode="inspect" onClose={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: /run again/i }))
    await waitFor(() => expect(run).toHaveBeenCalledTimes(2))
  })
})

describe('DiagnosePanel summary row (same height as Customize tabs)', () => {
  it('shows the verdict in a row sized like the Customize tab row', async () => {
    ;(window as any).api = { diagnose: { run: vi.fn().mockResolvedValue(result), copyReport: vi.fn() } }
    render(<DiagnosePanel open mode="inspect" onClose={() => {}} />)
    const row = await screen.findByTestId('diagnose-summary')
    expect(row.className).toContain('mb-4')
    expect(row.className).toContain('h-6')
    await waitFor(() => expect(row).toHaveTextContent('Problems found'))
  })
  it('says Checking while the check runs', () => {
    ;(window as any).api = { diagnose: { run: vi.fn(() => new Promise(() => {})), copyReport: vi.fn() } }
    render(<DiagnosePanel open mode="inspect" onClose={() => {}} />)
    expect(screen.getByTestId('diagnose-summary')).toHaveTextContent('Checking')
  })
})
