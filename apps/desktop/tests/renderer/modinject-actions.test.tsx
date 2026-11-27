import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { JSX } from 'react'
import { ModinjectActions, type AckEvents } from '../../src/renderer/src/capture/ModinjectActions'
import { EMPTY_MODINJECT_MESSAGES, type ModinjectActionMessages } from '../../src/shared/modinjectSettings'
import { ToastProvider } from '../../src/renderer/src/ui/toast'
import { ToastViewport } from '../../src/renderer/src/components/ToastViewport'

const ack = (): { fn: AckEvents; cb: () => ((e: any) => void) | undefined } => {
  let cb: ((e: any) => void) | undefined
  const fn = vi.fn((c: (e: any) => void) => { cb = c; return () => {} })
  return { fn: fn as unknown as AckEvents, cb: () => cb }
}

function renderActions(props: { online: boolean; send: any; ackEvents?: AckEvents; messages?: ModinjectActionMessages }): void {
  const ui = (
    <ToastProvider>
      <ModinjectActions online={props.online} send={props.send} ackEvents={props.ackEvents} messages={props.messages ?? EMPTY_MODINJECT_MESSAGES} />
      <ToastViewport />
    </ToastProvider>
  ) as JSX.Element
  render(ui)
}

describe('ModinjectActions', () => {
  it('composes a Display title and toasts the ack result', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c1', delivered: 1 })
    const a = ack()
    renderActions({ online: true, send, ackEvents: a.fn })

    fireEvent.click(screen.getByRole('button', { name: 'Compose Title' }))
    fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'Hello' } })
    fireEvent.change(screen.getByPlaceholderText('Subtitle (optional)'), { target: { value: 'World' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(send).toHaveBeenCalledWith('display', { kind: 'title', title: 'Hello', subtitle: 'World' }))
    await screen.findByText(/waiting for the client/i)
    a.cb()?.({ kind: 'command_ack', commandId: 'c1', status: 'ok' })
    await screen.findByText('Done.')
  })

  it('keeps the preset button clickable with no preset and toasts to set one', async () => {
    const send = vi.fn()
    renderActions({ online: true, send, messages: EMPTY_MODINJECT_MESSAGES })
    const preset = screen.getByRole('button', { name: 'Send preset Chat' })
    expect(preset).not.toBeDisabled()
    fireEvent.click(preset)
    await screen.findByText(/No preset message set/i)
    expect(send).not.toHaveBeenCalled()
  })

  it('sends a Display chat with the preset message when one is set', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'p1', delivered: 1 })
    renderActions({ online: true, send, messages: { ...EMPTY_MODINJECT_MESSAGES, displayChat: 'Hi there' } })
    const preset = screen.getByRole('button', { name: 'Send preset Chat' })
    expect(preset).not.toBeDisabled()
    fireEvent.click(preset)
    await waitFor(() => expect(send).toHaveBeenCalledWith('display', { kind: 'chat', text: 'Hi there' }))
  })

  it('composes a Run command and toasts not_applicable from the ack', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c2', delivered: 1 })
    const a = ack()
    renderActions({ online: true, send, ackEvents: a.fn })

    fireEvent.click(screen.getByRole('button', { name: 'Compose Run command' }))
    fireEvent.change(screen.getByPlaceholderText('/home (slash optional)'), { target: { value: '/home' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(send).toHaveBeenCalledWith('run', { kind: 'command', text: '/home' }))
    a.cb()?.({ kind: 'command_ack', commandId: 'c2', status: 'not_applicable' })
    await screen.findByText(/not applicable/i)
  })

  it('composes Kick with a custom reason and toasts done on ok ack', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'k1', delivered: 1 })
    const a = ack()
    renderActions({ online: true, send, ackEvents: a.fn })
    fireEvent.click(screen.getByRole('button', { name: 'Compose Kick' }))
    fireEvent.change(screen.getByPlaceholderText('Kick message (optional)'), { target: { value: ' bye ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Kick' }))
    await waitFor(() => expect(send).toHaveBeenCalledWith('kick', { kind: 'kick', reason: 'bye' }))
    await screen.findByText(/waiting for the client/i)
    a.cb()?.({ kind: 'command_ack', commandId: 'k1', status: 'ok' })
    await screen.findByText('Done.')
  })

  it('composes Kick without a reason and toasts not_applicable', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'k2', delivered: 1 })
    const a = ack()
    renderActions({ online: true, send, ackEvents: a.fn })
    fireEvent.click(screen.getByRole('button', { name: 'Compose Kick' }))
    fireEvent.click(screen.getByRole('button', { name: 'Kick' }))
    await waitFor(() => expect(send).toHaveBeenCalledWith('kick', { kind: 'kick', reason: undefined }))
    a.cb()?.({ kind: 'command_ack', commandId: 'k2', status: 'not_applicable' })
    await screen.findByText(/not applicable/i)
  })

  it('composes Connect with the address, disabled when blank, and toasts the ack', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'n1', delivered: 1 })
    const a = ack()
    renderActions({ online: true, send, ackEvents: a.fn })
    fireEvent.click(screen.getByRole('button', { name: 'Compose Connect' }))
    const submit = screen.getByRole('button', { name: 'Connect' })
    expect(submit).toBeDisabled()
    fireEvent.change(screen.getByPlaceholderText('host or host:port'), { target: { value: ' mc.x:25570 ' } })
    expect(submit).not.toBeDisabled()
    fireEvent.click(submit)
    await waitFor(() => expect(send).toHaveBeenCalledWith('connect', { kind: 'connect', address: 'mc.x:25570' }))
    await screen.findByText(/waiting for the client/i)
    a.cb()?.({ kind: 'command_ack', commandId: 'n1', status: 'ok' })
    await screen.findByText('Done.')
  })

  it('sends Disable chat On and toasts an ok ack', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'd1', delivered: 1 })
    const a = ack()
    renderActions({ online: true, send, ackEvents: a.fn })
    fireEvent.click(screen.getByRole('button', { name: 'Disable chat On' }))
    await waitFor(() => expect(send).toHaveBeenCalledWith('disable_chat', { kind: 'disable_chat', enabled: true }))
    await screen.findByText(/waiting for the client/i)
    a.cb()?.({ kind: 'command_ack', commandId: 'd1', status: 'ok' })
    await screen.findByText('Done.')
  })

  it('sends Disable chat Off', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'd2', delivered: 1 })
    renderActions({ online: true, send })
    fireEvent.click(screen.getByRole('button', { name: 'Disable chat Off' }))
    await waitFor(() => expect(send).toHaveBeenCalledWith('disable_chat', { kind: 'disable_chat', enabled: false }))
  })

  it('sends Anti-close On/Off and renders the tech-limit caption', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'a1', delivered: 1 })
    renderActions({ online: true, send })
    expect(screen.getByText(/cannot block the OS \(Task Manager \/ force-quit\)/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Anti-close On' }))
    await waitFor(() => expect(send).toHaveBeenCalledWith('anti_close', { kind: 'anti_close', enabled: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Anti-close Off' }))
    await waitFor(() => expect(send).toHaveBeenCalledWith('anti_close', { kind: 'anti_close', enabled: false }))
  })

  it('toasts player offline when delivered is 0', async () => {
    const send = vi.fn().mockResolvedValue({ commandId: 'c3', delivered: 0 })
    renderActions({ online: true, send })
    fireEvent.click(screen.getByRole('button', { name: 'Compose Title' }))
    fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'Hi' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await screen.findByText(/player offline/i)
  })

  it('toasts and does not send when an action is clicked while the player is offline', async () => {
    const send = vi.fn()
    renderActions({ online: false, send, messages: { ...EMPTY_MODINJECT_MESSAGES, displayChat: 'x' } })
    // Compose: offline click toasts instead of opening the dialog.
    fireEvent.click(screen.getByRole('button', { name: 'Compose Title' }))
    await screen.findByText(/player offline/i)
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
    // Preset + restriction clicks also toast, never call send.
    fireEvent.click(screen.getByRole('button', { name: 'Send preset Chat' }))
    fireEvent.click(screen.getByRole('button', { name: 'Disable chat On' }))
    expect(send).not.toHaveBeenCalled()
  })
})
