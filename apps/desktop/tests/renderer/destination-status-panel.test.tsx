import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import type { DestinationStatus } from '../../src/shared/mcping'
import { DestinationStatusPanel } from '../../src/renderer/src/components/DestinationStatusPanel'

const ping = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  ping.mockReset()
  ;(globalThis as any).window.api = { reverseProxy: { pingDestination: ping } }
})
afterEach(() => { vi.useRealTimers() })

const reachable: DestinationStatus = {
  reachable: true, latencyMs: 42, motd: 'Hello world', motdRuns: null,
  playersOnline: 3, playersMax: 20, favicon: null, version: '1.21', error: null
}

async function flush(): Promise<void> {
  await act(async () => { await vi.advanceTimersByTimeAsync(700) })
}

describe('DestinationStatusPanel', () => {
  it('renders the empty state when no destination is set', async () => {
    render(<DestinationStatusPanel host="" port={25565} />)
    expect(screen.getByText('Enter a destination to see its status.')).toBeTruthy()
  })

  it('pings after mount and renders reachable status', async () => {
    ping.mockResolvedValue(reachable)
    render(<DestinationStatusPanel host="mc.example.net" port={25565} />)
    await flush()
    expect(ping).toHaveBeenCalledWith('mc.example.net', 25565)
    expect(screen.getByText('Hello world')).toBeTruthy()
    expect(screen.getByText(/3\/20/)).toBeTruthy()
    expect(screen.getByText(/42\s*ms/)).toBeTruthy()
  })

  it('shows a dashed placeholder + Unreachable when offline (no verbose error, no repeated name inside)', async () => {
    ping.mockResolvedValue({ ...reachable, reachable: false, latencyMs: null, error: 'ECONNREFUSED' })
    const { container } = render(<DestinationStatusPanel host="mc.example.net" port={25565} />)
    await flush()
    // The title stays in the header; the body shows a short "Unreachable", not the raw error.
    expect(screen.queryByText('ECONNREFUSED')).toBeNull()
    expect(screen.getByText('Unreachable')).toBeTruthy()
    expect(container.querySelector('span[aria-hidden="true"]')).toBeTruthy()
    expect(screen.getByText('Destination status')).toBeTruthy()
  })

  it('does not ping an invalid host/port', async () => {
    ping.mockResolvedValue(reachable)
    render(<DestinationStatusPanel host="" port={25565} />)
    await flush()
    expect(ping).not.toHaveBeenCalled()
  })

  it('shows favicon when status is reachable and favicon is data:image/', async () => {
    const status = { ...reachable, favicon: 'data:image/png;base64,iVBORw0KGgo=' }
    ping.mockResolvedValue(status)
    const { container } = render(<DestinationStatusPanel host="mc.example.net" port={25565} />)
    await flush()
    const img = container.querySelector('img')
    expect(img).toBeTruthy()
    expect(img?.src).toBe('data:image/png;base64,iVBORw0KGgo=')
  })

  it('does not show favicon if it is not data:image/', async () => {
    const status = { ...reachable, favicon: 'https://example.com/favicon.png' }
    ping.mockResolvedValue(status)
    const { container } = render(<DestinationStatusPanel host="mc.example.net" port={25565} />)
    await flush()
    const img = container.querySelector('img')
    expect(img).toBeFalsy()
    const placeholder = container.querySelector('span[aria-hidden="true"]')
    expect(placeholder).toBeTruthy()
  })

  it('refresh button triggers a new pingDestination call', async () => {
    ping.mockResolvedValue(reachable)
    render(<DestinationStatusPanel host="mc.example.net" port={25565} />)
    await flush()
    expect(ping).toHaveBeenCalledTimes(1)

    const refreshButton = screen.getByRole('button', { name: /refresh/i })
    act(() => { fireEvent.click(refreshButton) })
    await flush()

    expect(ping).toHaveBeenCalledTimes(2)
    expect(ping).toHaveBeenLastCalledWith('mc.example.net', 25565)
  })

  it('renders the custom label in its header (shown in every state)', async () => {
    ping.mockResolvedValue({ ...reachable, reachable: false, latencyMs: null, error: 'ECONNREFUSED' })
    render(<DestinationStatusPanel host="mc.example.net" port={25565} label="Proxy status" />)
    await flush()
    expect(screen.getByText('Proxy status')).toBeTruthy()
    expect(screen.queryByText('ECONNREFUSED')).toBeNull()
  })

  it('uses the default label in its header', async () => {
    ping.mockResolvedValue({ ...reachable, reachable: false, latencyMs: null, error: 'Connection timeout' })
    render(<DestinationStatusPanel host="mc.example.net" port={25565} />)
    await flush()
    expect(screen.getByText('Destination status')).toBeTruthy()
    expect(screen.queryByText('Connection timeout')).toBeNull()
  })
})
