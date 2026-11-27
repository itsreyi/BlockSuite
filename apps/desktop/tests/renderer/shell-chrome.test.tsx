import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Topbar } from '../../src/renderer/src/components/Topbar'
import { ThemeProvider } from '../../src/renderer/src/ui/theme'

beforeEach(() => {
  ;(globalThis as any).window.api = {
    reverseProxy: { status: vi.fn().mockResolvedValue({ state: 'offline' }), onStatus: vi.fn(() => () => {}) }
  }
})

describe('Topbar', () => {
  it('shows the logo and the profile menu', () => {
    render(<ThemeProvider><Topbar username="reyi_" avatarUrl="http://x/a.png" onViewProfile={vi.fn()} onLogout={vi.fn()} /></ThemeProvider>)
    expect(screen.getByText('BlockSuite')).toBeTruthy()
    expect(screen.getByRole('button', { name: /account menu/i })).toBeTruthy()
    expect(screen.queryByTestId('connection-pill')).toBeNull()
    expect(screen.queryByRole('button', { name: /toggle theme/i })).toBeNull()
  })
})

