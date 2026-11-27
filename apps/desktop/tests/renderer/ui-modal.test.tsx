import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Modal } from '../../src/renderer/src/ui/Modal'

describe('Modal', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<Modal open={false} onClose={vi.fn()} title="T">body</Modal>)
    expect(container.firstChild).toBeNull()
  })
  it('shows the dialog, title and children when open', () => {
    render(<Modal open onClose={vi.fn()} title="Customize">body</Modal>)
    expect(screen.getByRole('dialog', { name: 'Customize' })).toBeTruthy()
    expect(screen.getByText('body')).toBeTruthy()
  })
  it('closes on Esc, scrim click and the close button, but not on content click', () => {
    const onClose = vi.fn()
    const { rerender } = render(<Modal open onClose={onClose} title="T"><div data-testid="content">x</div></Modal>)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /close/i }))
    expect(onClose).toHaveBeenCalledTimes(2)
    fireEvent.mouseDown(screen.getByTestId('content'))
    expect(onClose).toHaveBeenCalledTimes(2) // content click does not close
    fireEvent.mouseDown(screen.getByTestId('modal-scrim'))
    expect(onClose).toHaveBeenCalledTimes(3)
    rerender(<Modal open={false} onClose={onClose} title="T">x</Modal>)
  })
})
