import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { NavTab } from '../../src/renderer/src/ui/NavTab'

describe('NavTab', () => {
  it('renders a tab with the label and reflects active', () => {
    render(<NavTab label="Reverse Proxy" active onClick={() => {}} />)
    const tab = screen.getByRole('tab', { name: /reverse proxy/i })
    expect(tab).toHaveAttribute('aria-selected', 'true')
  })
  it('calls onClick', () => {
    const onClick = vi.fn()
    render(<NavTab label="Look" active={false} onClick={onClick} />)
    fireEvent.click(screen.getByRole('tab', { name: /look/i }))
    expect(onClick).toHaveBeenCalledOnce()
  })
})
