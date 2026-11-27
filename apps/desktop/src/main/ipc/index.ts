import { ipcMain, app, BrowserWindow, clipboard } from 'electron'
import { release as osRelease } from 'node:os'
import { checkConnectivity } from '../services/net'
import { pingDestination } from '../mcping/serverListPing'
import { chooseIconDataUri } from '../services/iconPicker'
import type { createAuthService } from '../auth/authService'
import type { createReverseProxyService } from '../reverseProxy/service'
import { saveReverseProxyConfig, loadReverseProxyConfig } from '../services/reverseProxyConfig'
import { loadCaptureConfig, saveCaptureConfig } from '../services/captureConfig'
import { loadModinjectViewPolicy, saveModinjectViewPolicy } from '../services/modinjectViewPolicy'
import { chooseCarrierJar, chooseOutputJar } from '../services/modinjectFilePicker'
import { readInjectLog, forgetToken } from '../services/modinjectInjectLog'
import { loadModinjectSettings, saveModinjectSettings } from '../services/modinjectSettings'
import type { ModinjectSettings } from '../../shared/modinjectSettings'
import { ApiError, type ApiClient } from '../api/client'
import type { createArtifactService } from '../services/artifactService'
import type { CaptureConfig } from '../../shared/capture'
import type { CaptureEventDto, CommandAction, CommandParams } from '@blocksuite2/contracts'
import type { AppLogEntry } from '../../shared/appLog'
import { geolocateIp } from '../capture/geoip'
import { resolveSkinUrl } from '../capture/skinResolve'
import { runDiagnosis, type DiagnoseDeps } from '../diagnose/runDiagnosis'
import { buildReport } from '../diagnose/report'
import { registerModinjectHandler } from './modinject'
import type { createInjectorService } from '../modinject/injectorService'
import { diagnosis, type Diagnosis, type DiagnoseResult } from '../../shared/diagnostics'

// Any handler that talks to the control plane can surface an ApiError. This
// wrapper does two things for every such handler:
//  - on a 401, the session is invalid: clear it, take the reverse proxy offline, and
//    tell every window so the renderer returns to the login screen
//    (spec "Error Handling": any control-plane 401 -> session cleared, back to login).
//  - always reject with a plain Error carrying just the user-facing message,
//    never the ApiError instance itself — ipcMain.handle serializes thrown
//    errors to the renderer as Electron's wrapper text and drops custom
//    fields, so the renderer must not depend on `status`/`code` surviving the trip.
async function guardApiErrors<T>(
  deps: {
    authService: ReturnType<typeof createAuthService>
    reverseProxyService: ReturnType<typeof createReverseProxyService>
    artifactService: ReturnType<typeof createArtifactService>
    captureStream: { start(): void; stop(): void }
    modinjectStream: { start(): void; stop(): void }
  },
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 401) {
        try { await deps.reverseProxyService.goOffline() } catch { /* best effort */ }
        deps.captureStream.stop()
        deps.modinjectStream.stop()
        // invalidate(), not logout(): the server just rejected this session's
        // token with a 401, so calling logout() would spend that same dead
        // token on POST /auth/logout only to earn a second, pointless 401.
        await deps.authService.invalidate()
        for (const w of BrowserWindow.getAllWindows()) w.webContents.send('auth:invalidated')
      }
      throw new Error(err.message)
    }
    throw err
  }
}

export function registerIpc(deps: {
  authService: ReturnType<typeof createAuthService>
  api: ApiClient
  reverseProxyService: ReturnType<typeof createReverseProxyService>
  controlPlaneUrl: string
  artifactService: ReturnType<typeof createArtifactService>
  injectorService: ReturnType<typeof createInjectorService>
  captureStream: { start(): void; stop(): void }
  modinjectStream: { start(): void; stop(): void }
  captureStore: { all(): CaptureEventDto[]; clear(): void; clearPlayer(playerUuid: string): void }
  appLog: { all(): AppLogEntry[] }
  diagnoseDeps?: DiagnoseDeps
  velocityTail?: () => string[]
  componentVersions?: () => Promise<Record<string, string>>
}): void {
  const { authService, api, reverseProxyService } = deps
  ipcMain.handle('auth:login', () => authService.login())
  ipcMain.handle('auth:logout', async () => {
    // Logging out must always take the reverse proxy offline first: once the
    // session is gone, the reverse proxy UI no longer renders and the user would
    // otherwise have no UI left to stop an already-online tunnel. Best
    // effort — a failure here must not prevent the session from clearing.
    try { await reverseProxyService.goOffline() } catch (err) {
      console.error('reverse proxy goOffline failed during logout', err)
    }
    deps.captureStream.stop()
    deps.modinjectStream.stop()
    deps.captureStore.clear()
    await authService.logout()
  })
  ipcMain.handle('auth:getSession', () => authService.getSession())
  ipcMain.handle('me:get', () => guardApiErrors(deps, () => api.getMe()))
  ipcMain.handle('wildcard:claim', (_e, label: string) => guardApiErrors(deps, () => api.claimWildcard(label)))
  ipcMain.handle('reverseProxy:goOnline', () => guardApiErrors(deps, () => reverseProxyService.goOnline()))
  ipcMain.handle('reverseProxy:goOffline', () => reverseProxyService.goOffline())
  ipcMain.handle('reverseProxy:status', () => reverseProxyService.status())
  ipcMain.handle('reverseProxy:getConfig', () => loadReverseProxyConfig())
  ipcMain.handle('reverseProxy:saveConfig', (_e, cfg) => saveReverseProxyConfig(cfg))
  ipcMain.handle('reverseProxy:pingDestination', (_e, host: string, port: number) => pingDestination(host, port))
  ipcMain.handle('reverseProxy:chooseIcon', () => chooseIconDataUri())
  ipcMain.handle('reverseProxy:kickPlayer', (_e, playerUuid: string) => reverseProxyService.kickPlayer(playerUuid))
  registerModinjectHandler(ipcMain, deps.injectorService)
  ipcMain.handle('net:checkConnectivity', () => checkConnectivity(deps.controlPlaneUrl))
  ipcMain.handle('app:getVersion', () => app.getVersion())
  ipcMain.handle('app:getLogs', () => deps.appLog.all())
  ipcMain.handle('artifacts:ensure', () => guardApiErrors(deps, () => deps.artifactService.ensureArtifacts(['velocity', 'plugin'])))
  ipcMain.handle('capture:start', () => { deps.captureStream.start(); deps.modinjectStream.start() })
  ipcMain.handle('capture:stop', () => { deps.captureStream.stop(); deps.modinjectStream.stop() })
  ipcMain.handle('capture:getHistory', () => deps.captureStore.all())
  ipcMain.handle('capture:clearHistory', () => deps.captureStore.clear())
  ipcMain.handle('capture:clearPlayer', (_e, playerUuid: string) => deps.captureStore.clearPlayer(playerUuid))
  ipcMain.handle('capture:geolocate', (_e, ip: string) => geolocateIp(ip))
  ipcMain.handle('capture:resolveSkin', (_e, uuid: string) => resolveSkinUrl(uuid))
  ipcMain.handle('capture:getConfig', () => loadCaptureConfig())
  ipcMain.handle('capture:saveConfig', (_e, cfg: CaptureConfig) => saveCaptureConfig(cfg))
  // Mod Injector tab: history comes from the server (not a local store), and the
  // capture policy is a per-owner VIEW filter (the mod always captures all).
  ipcMain.handle('modinject:getHistory', () => guardApiErrors(deps, () => api.getModinjectHistory()))
  ipcMain.handle('modinject:getPresence', () => guardApiErrors(deps, () => api.getModinjectPresence()))
  ipcMain.handle('modinject:getClient', (_e, playerUuid: string) => guardApiErrors(deps, () => api.getModinjectClient(playerUuid)))
  ipcMain.handle('modinject:clear', (_e, playerUuid?: string | null) => guardApiErrors(deps, () => api.clearModinject(playerUuid ?? null)))
  ipcMain.handle('modinject:command', (_e, playerUuid: string, action: CommandAction, params: CommandParams) => guardApiErrors(deps, () => api.sendModinjectCommand(playerUuid, action, params)))
  ipcMain.handle('modinject:listTokens', () => guardApiErrors(deps, () => api.listModinjectTokens()))
  ipcMain.handle('modinject:revokeToken', (_e, id: string) => guardApiErrors(deps, () => api.revokeModinjectToken(id)))
  ipcMain.handle('modinject:getViewPolicy', () => loadModinjectViewPolicy())
  ipcMain.handle('modinject:saveViewPolicy', (_e, cfg: CaptureConfig) => saveModinjectViewPolicy(cfg))
  ipcMain.handle('modinject:chooseCarrier', () => chooseCarrierJar())
  ipcMain.handle('modinject:chooseOutput', (_e, suggestedName?: string) => chooseOutputJar({ suggestedName }))
  ipcMain.handle('modinject:getInjectLog', () => readInjectLog())
  ipcMain.handle('modinject:forgetToken', (_e, tokenId: string) => forgetToken(tokenId))
  ipcMain.handle('modinject:getSettings', () => loadModinjectSettings())
  ipcMain.handle('modinject:saveSettings', (_e, s: ModinjectSettings) => saveModinjectSettings(s))
  // `dest` is the destination currently on screen (the form is only saved at
  // Go Online); everything else comes from the saved settings.
  ipcMain.handle('diagnose:run', async (_e, dest?: { destinationHost: string; destinationPort: number }): Promise<DiagnoseResult> => {
    const saved = await loadReverseProxyConfig()
    const cfg = dest
      ? { forwardingMode: 'none' as const, forwardingSecret: null, ...(saved ?? {}), destinationHost: dest.destinationHost, destinationPort: dest.destinationPort }
      : saved
    if (!cfg) return { steps: [{ id: 'local', status: 'error', diagnoses: [diagnosis('DEST_NOT_CONFIGURED')] }], verdict: 'error' }
    if (!deps.diagnoseDeps) throw new Error('diagnostics are not available')
    return runDiagnosis(cfg, deps.diagnoseDeps)
  })
  ipcMain.handle('diagnose:copyReport', async (_e, d: Diagnosis | null) => {
    clipboard.writeText(buildReport({
      appVersion: app.getVersion(), platform: process.platform, arch: process.arch, osRelease: osRelease(),
      config: await loadReverseProxyConfig(), diagnosis: d ?? null,
      appLog: deps.appLog.all().map((e) => `${e.time} [${e.level}] ${e.message}`),
      velocityLog: deps.velocityTail?.() ?? [],
      components: await (deps.componentVersions?.() ?? Promise.resolve({}))
    }))
  })
}
