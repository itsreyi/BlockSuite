import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Button, IconButton } from '../../src/renderer/src/ui/Button'
import { Icon } from '../../src/renderer/src/ui/Icon'
import { Trash2 } from 'lucide-react'

describe('Button', () => {
  it('defaults to the primary/md variant', () => {
    render(<Button>Go</Button>)
    const b = screen.getByRole('button', { name: 'Go' })
    expect(b.getAttribute('data-variant')).toBe('primary')
    expect(b.getAttribute('data-size')).toBe('md')
    expect(b.className).toContain('focus-ring')
  })
  it('applies the requested variant and size', () => {
    render(<Button variant="danger" size="sm">Del</Button>)
    const b = screen.getByRole('button', { name: 'Del' })
    expect(b.getAttribute('data-variant')).toBe('danger')
    expect(b.getAttribute('data-size')).toBe('sm')
  })
  it('forwards disabled', () => {
    render(<Button disabled>X</Button>)
    expect(screen.getByRole('button', { name: 'X' })).toBeDisabled()
  })
})

describe('IconButton', () => {
  it('exposes its accessible name and the focus ring', () => {
    render(<IconButton aria-label="Refresh"><Icon icon={Trash2} /></IconButton>)
    const b = screen.getByRole('button', { name: 'Refresh' })
    expect(b.className).toContain('focus-ring')
  })
})

describe('Icon', () => {
  it('renders an svg marked aria-hidden with stroke width 1.5', () => {
    const { container } = render(<Icon icon={Trash2} size={20} />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.getAttribute('stroke-width')).toBe('1.5')
  })
})
