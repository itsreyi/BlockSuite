import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ProfileMenu } from '../../src/renderer/src/components/ProfileMenu'

function setup() {
  const onViewProfile = vi.fn(), onLogout = vi.fn()
  render(
    <ProfileMenu username="reyi_" avatarUrl="http://x/a.png" onViewProfile={onViewProfile} onLogout={onLogout} />
  )
  return { onViewProfile, onLogout }
}

describe('ProfileMenu', () => {
  it('shows the username and avatar, and opens the dropdown on click', () => {
    setup()
    expect(screen.getByText('reyi_')).toBeTruthy()
    const avatar = screen.getByRole('button', { name: /account menu/i }).querySelector('img')
    expect(avatar).toBeTruthy()
    expect(avatar?.getAttribute('src')).toBe('http://x/a.png')
    expect(screen.queryByRole('menuitem', { name: /logout/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    expect(screen.getByRole('menuitem', { name: /app settings/i })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: /logout/i })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: /view profile/i })).toBeNull()
  })
  it('fires the right callbacks', () => {
    const { onViewProfile, onLogout } = setup()
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /app settings/i }))
    expect(onViewProfile).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /logout/i }))
    expect(onLogout).toHaveBeenCalled()
  })
  it('closes on Escape', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    expect(screen.getByRole('menuitem', { name: /logout/i })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menuitem', { name: /logout/i })).toBeNull()
  })
  it('closes on outside click', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    expect(screen.getByRole('menuitem', { name: /logout/i })).toBeTruthy()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menuitem', { name: /logout/i })).toBeNull()
  })
})
