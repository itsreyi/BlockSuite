import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { TopNav } from '../../src/renderer/src/components/TopNav'

describe('TopNav', () => {
  it('renders a tab per module and marks the active one', () => {
    render(<TopNav active="reverse-proxy" onSelect={() => {}} />)
    expect(screen.getByRole('tab', { name: /reverse proxy/i })).toHaveAttribute('aria-selected', 'true')
  })
  it('calls onSelect with the feature key', () => {
    const onSelect = vi.fn()
    render(<TopNav active="reverse-proxy" onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('tab', { name: /reverse proxy/i }))
    expect(onSelect).toHaveBeenCalledWith('reverse-proxy')
  })
})
