import type { JSX } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { cn } from '../../src/renderer/src/ui/utils'
import { ThemeProvider, useTheme } from '../../src/renderer/src/ui/theme'

function Probe(): JSX.Element {
  const { theme, toggle, setTheme } = useTheme()
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <button onClick={toggle}>toggle</button>
      <button onClick={() => setTheme('light')}>light</button>
    </div>
  )
}

describe('cn', () => {
  it('merges and de-dupes conflicting tailwind classes', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4')
    expect(cn('a', false && 'b', 'c')).toBe('a c')
  })
})

describe('ThemeProvider', () => {
  beforeEach(() => { try { localStorage.clear() } catch { /* ignore */ } document.documentElement.removeAttribute('data-theme') })

  it('defaults to dark and sets data-theme on <html>', () => {
    render(<ThemeProvider><Probe /></ThemeProvider>)
    expect(screen.getByTestId('theme').textContent).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('toggle flips the theme, updates the attribute, and persists', () => {
    render(<ThemeProvider><Probe /></ThemeProvider>)
    act(() => { screen.getByText('toggle').click() })
    expect(screen.getByTestId('theme').textContent).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem('bs2-theme')).toBe('light')
  })

  it('reads a persisted theme on mount', () => {
    localStorage.setItem('bs2-theme', 'light')
    render(<ThemeProvider><Probe /></ThemeProvider>)
    expect(screen.getByTestId('theme').textContent).toBe('light')
  })

  it('does not throw when localStorage throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => render(<ThemeProvider><Probe /></ThemeProvider>)).not.toThrow()
    expect(screen.getByTestId('theme').textContent).toBe('dark')
    spy.mockRestore()
  })
})
