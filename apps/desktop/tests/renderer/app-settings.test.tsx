import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AppSettingsPage } from '../../src/renderer/src/components/AppSettingsPage'
import { ThemeProvider } from '../../src/renderer/src/ui/theme'
import type { Session } from '../../src/shared/types'

const session: Session = { discordId: '42', username: 'reyi_', avatarUrl: 'http://x/a.png' }

beforeEach(() => {
  ;(globalThis as any).window.api = {
    me: { get: vi.fn().mockResolvedValue({ user: { id: '1', discordId: '42', username: 'reyi_', avatarUrl: 'http://x/a.png' }, wildcard: { id: 'w', label: 'reyi' } }) }
  }
})

describe('AppSettingsPage', () => {
  it('renders identity + wildcard host', async () => {
    render(<ThemeProvider><AppSettingsPage session={session} /></ThemeProvider>)
    expect(screen.getByText('reyi_')).toBeTruthy()
    expect(screen.getByText(/Discord ID: 42/)).toBeTruthy()
    expect(await screen.findByText('reyi.mineroute.net')).toBeTruthy()
  })
  it('falls back when there is no wildcard', async () => {
    ;(window.api as any).me.get = vi.fn().mockResolvedValue({ user: { id: '1', discordId: '42', username: 'reyi_', avatarUrl: null }, wildcard: null })
    render(<ThemeProvider><AppSettingsPage session={session} /></ThemeProvider>)
    expect(await screen.findByText('—')).toBeTruthy()
  })
  it('renders the Account and Appearance cards', async () => {
    render(<ThemeProvider><AppSettingsPage session={session} /></ThemeProvider>)
    expect(screen.getByText('Account')).toBeTruthy()
    expect(screen.getByText('Appearance')).toBeTruthy()
  })
  it('flips the theme via the Appearance card', async () => {
    document.documentElement.removeAttribute('data-theme')
    try { localStorage.clear() } catch { /* ignore */ }
    render(<ThemeProvider><AppSettingsPage session={session} /></ThemeProvider>)
    await screen.findByText('reyi.mineroute.net')
    const light = screen.getByRole('button', { name: /^light$/i })
    fireEvent.click(light)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(screen.getByRole('button', { name: /^light$/i }).getAttribute('data-variant')).toBe('primary')
  })
})
