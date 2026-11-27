import type { IpcMain } from 'electron'
import type { createInjectorService } from '../modinject/injectorService'
import { InjectError } from '../modinject/types'
import { recordInject } from '../services/modinjectInjectLog'

type InjectorService = ReturnType<typeof createInjectorService>

export function registerModinjectHandler(ipcMain: IpcMain, injectorService: InjectorService): void {
  ipcMain.handle('modinject:inject', async (_e, arg: { carrierPath: string; outPath: string; label: string | null; version?: string; requireConsent?: boolean }) => {
    try {
      const res = await injectorService.inject(arg)
      // Capture the carrier's name/version/icon locally, keyed by the token id, so
      // the Mod Injector cards can show them (the server token knows none of this).
      recordInject({
        tokenId: res.tokenId,
        name: res.carrierName,
        version: res.payloadVersion,
        label: arg.label,
        iconDataUri: res.iconDataUri,
        injectedAt: new Date().toISOString()
      })
      return res
    } catch (err) {
      // Custom error fields do not survive ipcMain.handle; send code + message only.
      if (err instanceof InjectError) throw new Error(`${err.code}: ${err.message}`)
      throw err
    }
  })

  ipcMain.handle('modinject:inspectCarrier', async (_e, carrierPath: string) => {
    try {
      return await injectorService.inspectCarrier(carrierPath)
    } catch (err) {
      if (err instanceof InjectError) throw new Error(`${err.code}: ${err.message}`)
      throw err
    }
  })
}
