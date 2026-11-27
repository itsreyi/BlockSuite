import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Card, CardHeader, CardContent } from '../../src/renderer/src/ui/Card'
import { Input } from '../../src/renderer/src/ui/Input'
import { Select } from '../../src/renderer/src/ui/Select'
import { Badge } from '../../src/renderer/src/ui/Badge'

describe('Card', () => {
  it('renders a console-label header, an action slot, and content', () => {
    render(
      <Card>
        <CardHeader action={<button>act</button>}>Destination</CardHeader>
        <CardContent>body</CardContent>
      </Card>
    )
    const h = screen.getByRole('heading', { name: 'Destination' })
    expect(h.className).toContain('uppercase')
    expect(screen.getByRole('button', { name: 'act' })).toBeTruthy()
    expect(screen.getByText('body')).toBeTruthy()
  })
})

describe('Input', () => {
  it('renders an input with the focus ring and forwards value', () => {
    render(<Input defaultValue="host" aria-label="Host" />)
    const el = screen.getByLabelText('Host') as HTMLInputElement
    expect(el.tagName).toBe('INPUT')
    expect(el.className).toContain('focus-ring')
    expect(el.value).toBe('host')
  })
})

describe('Select', () => {
  it('renders a native select with options', () => {
    render(<Select aria-label="Forwarding"><option value="none">none</option></Select>)
    const el = screen.getByLabelText('Forwarding')
    expect(el.tagName).toBe('SELECT')
    expect(el.className).toContain('focus-ring')
  })
})

describe('Badge', () => {
  it('defaults to online and applies the requested variant', () => {
    const { rerender } = render(<Badge>Online</Badge>)
    expect(screen.getByText('Online').getAttribute('data-variant')).toBe('online')
    rerender(<Badge variant="error">Down</Badge>)
    expect(screen.getByText('Down').getAttribute('data-variant')).toBe('error')
  })
})
