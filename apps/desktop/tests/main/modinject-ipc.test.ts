import { describe, it, expect, vi } from 'vitest'
import { registerModinjectHandler } from '../../src/main/ipc/modinject'
import { InjectError } from '../../src/main/modinject/types'

function fakeIpc() {
  const handlers = new Map<string, (e: unknown, arg: unknown) => unknown>()
  return { ipcMain: { handle: (ch: string, fn: (e: unknown, a: unknown) => unknown) => handlers.set(ch, fn) }, handlers }
}

describe('modinject:inject handler', () => {
  it('returns the InjectResult on success', async () => {
    const { ipcMain, handlers } = fakeIpc()
    const injectorService = { inject: vi.fn(async () => ({ outPath: '/o.jar', tokenId: 't1', payloadVersion: '1.21.11', carrierName: 'Cool' })) }
    registerModinjectHandler(ipcMain as never, injectorService as never)
    const res = await handlers.get('modinject:inject')!({}, { carrierPath: '/c.jar', outPath: '/o.jar', label: null })
    expect(res).toMatchObject({ tokenId: 't1', payloadVersion: '1.21.11' })
  })

  it('rejects with "<code>: <message>" on an InjectError', async () => {
    const { ipcMain, handlers } = fakeIpc()
    const injectorService = { inject: vi.fn(async () => { throw new InjectError('NotFabric', 'no fabric.mod.json in jar') }) }
    registerModinjectHandler(ipcMain as never, injectorService as never)
    await expect(handlers.get('modinject:inject')!({}, { carrierPath: '/c.jar', outPath: '/o.jar', label: null }))
      .rejects.toThrow('NotFabric: no fabric.mod.json in jar')
  })

  it('propagates non-InjectError throws', async () => {
    const { ipcMain, handlers } = fakeIpc()
    const injectorService = { inject: vi.fn(async () => { throw new TypeError('boom') }) }
    registerModinjectHandler(ipcMain as never, injectorService as never)
    await expect(handlers.get('modinject:inject')!({}, { carrierPath: '/c.jar', outPath: '/o.jar', label: null }))
      .rejects.toThrow('boom')
  })
})
