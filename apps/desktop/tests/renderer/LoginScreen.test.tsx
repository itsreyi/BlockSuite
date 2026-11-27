import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { LoginScreen } from '../../src/renderer/src/screens/LoginScreen'

describe('LoginScreen', () => {
  it('renders a login button and the Block Suite title', () => {
    render(<LoginScreen onLogin={vi.fn().mockResolvedValue(undefined)} />)
    expect(screen.getByRole('button', { name: /login/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /block suite/i })).toBeInTheDocument()
  })
  it('calls onLogin on click', async () => {
    const onLogin = vi.fn().mockResolvedValue(undefined)
    render(<LoginScreen onLogin={onLogin} />)
    fireEvent.click(screen.getByRole('button', { name: /login/i }))
    await waitFor(() => expect(onLogin).toHaveBeenCalledOnce())
  })
  it('shows error when onLogin rejects', async () => {
    const onLogin = vi.fn().mockRejectedValue(new Error('nope'))
    render(<LoginScreen onLogin={onLogin} />)
    fireEvent.click(screen.getByRole('button', { name: /login/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
  })
})
