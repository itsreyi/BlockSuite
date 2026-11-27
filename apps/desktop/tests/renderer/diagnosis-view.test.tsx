import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DiagnosisView } from '../../src/renderer/src/components/DiagnosisView'
import { diagnosis } from '../../src/shared/diagnostics'

describe('DiagnosisView', () => {
  it('shows title, explanation, fix steps and detail from the catalogue', () => {
    render(<DiagnosisView diagnosis={diagnosis('NEEDS_MODERN_FORWARDING', { detail: 'This server requires you to connect with Velocity.' })} />)
    expect(screen.getByText('Your server expects Velocity modern forwarding')).toBeInTheDocument()
    expect(screen.getByText(/choose Modern/)).toBeInTheDocument()
    expect(screen.getByText('This server requires you to connect with Velocity.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /troubleshooting/i })).toHaveAttribute('href', 'https://block-suite.net/wiki/troubleshooting#needs-modern-forwarding')
    expect(screen.queryByRole('button', { name: /copy report/i })).toBeNull()
  })
  it('a bug offers Copy report', async () => {
    const copyReport = vi.fn().mockResolvedValue(undefined)
    ;(window as any).api = { diagnose: { copyReport } }
    const d = diagnosis('UNKNOWN', { detail: 'boom' })
    render(<DiagnosisView diagnosis={d} />)
    expect(screen.getByText(/looks like a Block Suite bug/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /copy report/i }))
    expect(copyReport).toHaveBeenCalledWith(d)
  })
})
