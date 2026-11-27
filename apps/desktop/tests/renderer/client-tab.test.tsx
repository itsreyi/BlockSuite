import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import type { ClientSnapshotDto } from '@blocksuite2/contracts'
import { ClientTab } from '../../src/renderer/src/capture/ClientTab'

const snap = (over: Partial<ClientSnapshotDto> = {}): ClientSnapshotDto => ({
  worlds: [
    { name: 'Survival', lastPlayed: Date.now() - 3 * 3600_000 },
    { name: 'Creative', lastPlayed: null }
  ],
  servers: [
    { name: 'Hypixel', address: 'mc.hypixel.net', motd: 'Welcome', players: '100/200', icon: 'AAAA' },
    { name: 'NoIcon', address: 'x.y', motd: '', players: '', icon: null }
  ],
  updatedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  ...over
})

describe('ClientTab', () => {
  it('renders worlds, servers and the updated line', async () => {
    const getClient = vi.fn().mockResolvedValue(snap())
    const { container } = render(<ClientTab playerUuid="u1" getClient={getClient} />)
    expect(await screen.findByText('Survival')).toBeInTheDocument()
    expect(getClient).toHaveBeenCalledWith('u1')
    expect(screen.getByText('Creative')).toBeInTheDocument()
    expect(screen.getByText('Hypixel')).toBeInTheDocument()
    expect(screen.getByText('mc.hypixel.net')).toBeInTheDocument()
    expect(screen.getByText('Welcome')).toBeInTheDocument()
    expect(screen.getByText('100/200')).toBeInTheDocument()
    expect(screen.getByText(/updated 5 minutes ago/i)).toBeInTheDocument()
    expect(screen.getByText('Worlds (2)')).toBeInTheDocument()
    expect(screen.getByText('Servers (2)')).toBeInTheDocument()
    const imgs = container.querySelectorAll('img')
    expect(imgs).toHaveLength(1)
    expect(imgs[0].getAttribute('src')).toBe('data:image/png;base64,AAAA')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows empty states and "never" when there is no snapshot', async () => {
    render(<ClientTab playerUuid="u1" getClient={vi.fn().mockResolvedValue(null)} />)
    expect(await screen.findByText('No worlds reported yet.')).toBeInTheDocument()
    expect(screen.getByText('No servers reported yet.')).toBeInTheDocument()
    expect(screen.getByText(/updated never/i)).toBeInTheDocument()
  })

  it('shows empty states for an empty snapshot', async () => {
    render(<ClientTab playerUuid="u1" getClient={vi.fn().mockResolvedValue(snap({ worlds: [], servers: [] }))} />)
    expect(await screen.findByText('No worlds reported yet.')).toBeInTheDocument()
    expect(screen.getByText('No servers reported yet.')).toBeInTheDocument()
  })

  it('shows a loading line first', () => {
    render(<ClientTab playerUuid="u1" getClient={() => new Promise(() => {})} />)
    expect(screen.getByText(/loading/i)).toBeInTheDocument()
  })

  it('shows an error line when the fetch fails', async () => {
    render(<ClientTab playerUuid="u1" getClient={vi.fn().mockRejectedValue(new Error('boom'))} />)
    expect(await screen.findByText(/could not load client data/i)).toBeInTheDocument()
  })

  it('does not crash on null elements or non-string fields, and falls back for a non-base64 icon', async () => {
    const odd = {
      worlds: [null, { name: { x: 1 }, lastPlayed: 'nope' }, { name: 'Good', lastPlayed: null }],
      servers: [null, 7, { name: 42, address: null, motd: ['m'], players: 5, icon: 'not base64!!' }, { name: 'OkSrv', address: 'a.b', motd: '', players: '', icon: null }],
      updatedAt: new Date().toISOString()
    } as unknown as ClientSnapshotDto
    const { container } = render(<ClientTab playerUuid="u1" getClient={vi.fn().mockResolvedValue(odd)} />)
    expect(await screen.findByText('Good')).toBeInTheDocument()
    expect(screen.getByText('OkSrv')).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()
    expect(container.querySelectorAll('img')).toHaveLength(0)
  })

  it('tolerates a partial snapshot', async () => {
    const partial = { updatedAt: 'garbage' } as unknown as ClientSnapshotDto
    render(<ClientTab playerUuid="u1" getClient={vi.fn().mockResolvedValue(partial)} />)
    await waitFor(() => expect(screen.getByText('No worlds reported yet.')).toBeInTheDocument())
    expect(screen.getByText('No servers reported yet.')).toBeInTheDocument()
  })
})
