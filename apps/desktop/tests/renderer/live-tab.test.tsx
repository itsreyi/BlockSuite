import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { LiveTab, type OnLive } from '../../src/renderer/src/capture/LiveTab'
import { ToastProvider } from '../../src/renderer/src/ui/toast'

const UUID = 'u-1'
const live = (): { fn: OnLive; emit: (e: unknown) => void } => {
  let cb: ((e: any) => void) | undefined
  const fn = vi.fn((c: (e: any) => void) => { cb = c; return () => { cb = undefined } })
  return { fn: fn as unknown as OnLive, emit: (e) => act(() => { cb?.(e) }) }
}
const mount = (props: { online: boolean; send: any; onLive: OnLive }) =>
  render(
    <ToastProvider>
      <LiveTab online={props.online} playerUuid={UUID} send={props.send} onLive={props.onLive} />
    </ToastProvider>
  )

afterEach(() => { vi.useRealTimers() })

describe('LiveTab', () => {
  it('coordinates_startsOnMount_rendersPosition', () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    const l = live()
    mount({ online: true, send, onLive: l.fn })
    expect(send).toHaveBeenCalledWith('locate', { kind: 'locate', enabled: true })
    l.emit({ kind: 'position', playerUuid: 'other', x: 9, y: 9, z: 9, dimension: 'x', worldName: null, serverHost: null })
    l.emit({ kind: 'position', playerUuid: UUID, x: 10.54, y: 64, z: -20, dimension: 'minecraft:overworld', worldName: 'MyWorld', serverHost: null })
    expect(screen.getByText('10.5')).toBeInTheDocument()
    expect(screen.getByText('64.0')).toBeInTheDocument()
    expect(screen.getByText('-20.0')).toBeInTheDocument()
    expect(screen.getByText('minecraft:overworld')).toBeInTheDocument()
    expect(screen.getByText('MyWorld')).toBeInTheDocument()
  })

  it('ignores a watch frame for another player', () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    const l = live()
    mount({ online: true, send, onLive: l.fn })
    l.emit({ kind: 'watch_frame', playerUuid: 'other', dataUri: 'data:image/jpeg;base64,ZZZ', width: 1, height: 1, seq: 1 })
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('clears the last position/frame when the player goes offline', () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    const l = live()
    const ui = (online: boolean) => (
      <ToastProvider><LiveTab online={online} playerUuid={UUID} send={send} onLive={l.fn} /></ToastProvider>
    )
    const { rerender } = render(ui(true))
    l.emit({ kind: 'position', playerUuid: UUID, x: 1, y: 2, z: 3, dimension: 'd', worldName: null, serverHost: null })
    l.emit({ kind: 'watch_frame', playerUuid: UUID, dataUri: 'data:image/jpeg;base64,AAA', width: 1, height: 1, seq: 1 })
    expect(screen.getByRole('img')).toBeInTheDocument()
    rerender(ui(false))
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.queryByText('1.0')).toBeNull()
  })

  it('pause stops the stream and resume restarts it', () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    mount({ online: true, send, onLive: live().fn })
    act(() => { screen.getByRole('button', { name: /pause coordinates/i }).click() })
    expect(send).toHaveBeenCalledWith('locate', { kind: 'locate', enabled: false })
    const startsBefore = send.mock.calls.filter((c) => c[0] === 'locate' && c[1].enabled === true).length
    act(() => { screen.getByRole('button', { name: /resume coordinates/i }).click() })
    expect(send.mock.calls.filter((c) => c[0] === 'locate' && c[1].enabled === true).length).toBe(startsBefore + 1)
  })

  it('watch_rendersLatestFrame', () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    const l = live()
    mount({ online: true, send, onLive: l.fn })
    expect(send).toHaveBeenCalledWith('watch', { kind: 'watch', enabled: true })
    expect(screen.getAllByText(/waiting for the client/i).length).toBe(2)
    l.emit({ kind: 'watch_frame', playerUuid: UUID, dataUri: 'data:image/jpeg;base64,AAA', width: 320, height: 180, seq: 1 })
    l.emit({ kind: 'watch_frame', playerUuid: UUID, dataUri: 'data:image/jpeg;base64,BBB', width: 320, height: 180, seq: 2 })
    expect(screen.getByRole('img')).toHaveAttribute('src', 'data:image/jpeg;base64,BBB')
  })

  it('clicking the watch frame opens a 16:9 modal with the live screen', () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    const l = live()
    mount({ online: true, send, onLive: l.fn })
    l.emit({ kind: 'watch_frame', playerUuid: UUID, dataUri: 'data:image/jpeg;base64,AAA', width: 320, height: 180, seq: 1 })
    act(() => { screen.getByRole('button', { name: /larger 16:9 view/i }).click() })
    const dialog = screen.getByRole('dialog', { name: /live screen/i })
    expect(dialog).toBeInTheDocument()
    // The modal keeps updating from the same frame state.
    l.emit({ kind: 'watch_frame', playerUuid: UUID, dataUri: 'data:image/jpeg;base64,BBB', width: 320, height: 180, seq: 2 })
    expect(screen.getByRole('dialog').querySelector('img')).toHaveAttribute('src', 'data:image/jpeg;base64,BBB')
  })

  it('closes the expanded screen modal when the player goes offline', () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    const l = live()
    const ui = (online: boolean) => (
      <ToastProvider><LiveTab online={online} playerUuid={UUID} send={send} onLive={l.fn} /></ToastProvider>
    )
    const { rerender } = render(ui(true))
    l.emit({ kind: 'watch_frame', playerUuid: UUID, dataUri: 'data:image/jpeg;base64,AAA', width: 320, height: 180, seq: 1 })
    act(() => { screen.getByRole('button', { name: /larger 16:9 view/i }).click() })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    rerender(ui(false))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('heartbeats every ~5s', () => {
    vi.useFakeTimers()
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    mount({ online: true, send, onLive: live().fn })
    const before = send.mock.calls.filter((c) => c[0] === 'locate').length
    act(() => { vi.advanceTimersByTime(5100) })
    expect(send.mock.calls.filter((c) => c[0] === 'locate').length).toBe(before + 1)
  })

  it('stopsOnUnmount', () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    const { unmount } = mount({ online: true, send, onLive: live().fn })
    unmount()
    expect(send).toHaveBeenCalledWith('locate', { kind: 'locate', enabled: false })
    expect(send).toHaveBeenCalledWith('watch', { kind: 'watch', enabled: false })
  })

  it('stopRoutedToOldPlayerOnSwitch', () => {
    const sendA = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    const sendB = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    const onLive = live().fn
    const ui = (uuid: string, send: any) => (
      <ToastProvider><LiveTab online playerUuid={uuid} send={send} onLive={onLive} /></ToastProvider>
    )
    const { rerender, unmount } = render(ui('A', sendA))
    rerender(ui('B', sendB))
    expect(sendA).toHaveBeenCalledWith('locate', { kind: 'locate', enabled: false })
    expect(sendB).not.toHaveBeenCalledWith('locate', { kind: 'locate', enabled: false })
    expect(sendB).toHaveBeenCalledWith('locate', { kind: 'locate', enabled: true })
    unmount()
    expect(sendB).toHaveBeenCalledWith('watch', { kind: 'watch', enabled: false })
  })

  it('offline_disables', () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c', delivered: 1 })
    mount({ online: false, send, onLive: live().fn })
    expect(send).not.toHaveBeenCalled()
    expect(screen.getAllByText(/offline/i).length).toBeGreaterThan(0)
    for (const b of screen.getAllByRole('button')) expect(b).toBeDisabled()
  })
})
