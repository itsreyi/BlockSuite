import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { WildcardClaim } from '../../src/renderer/src/components/WildcardClaim'

describe('WildcardClaim', () => {
  it('rejects an invalid label before calling onClaim', async () => {
    const onClaim = vi.fn().mockResolvedValue(undefined)
    render(<WildcardClaim onClaim={onClaim} />)
    fireEvent.change(screen.getByLabelText(/wildcard/i), { target: { value: 'AB' } })
    fireEvent.click(screen.getByRole('button', { name: /claim/i }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(onClaim).not.toHaveBeenCalled()
  })
  it('calls onClaim with a valid label', async () => {
    const onClaim = vi.fn().mockResolvedValue(undefined)
    render(<WildcardClaim onClaim={onClaim} />)
    fireEvent.change(screen.getByLabelText(/wildcard/i), { target: { value: 'pati' } })
    fireEvent.click(screen.getByRole('button', { name: /claim/i }))
    await waitFor(() => expect(onClaim).toHaveBeenCalledWith('pati'))
  })
  it('shows the error when onClaim rejects', async () => {
    const onClaim = vi.fn().mockRejectedValue(new Error('Label is already taken.'))
    render(<WildcardClaim onClaim={onClaim} />)
    fireEvent.change(screen.getByLabelText(/wildcard/i), { target: { value: 'taken' } })
    fireEvent.click(screen.getByRole('button', { name: /claim/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/already taken/i)
  })
})
