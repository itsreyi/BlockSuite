import { contextBridge, ipcRenderer } from 'electron'
import type { CaptureEventDto, ClientSnapshotDto, MeResponse, ModinjectTokenSummary, WildcardDto, CommandAction, CommandParams, ModinjectCommandResponse, LivePositionDto, LiveFrameDto } from '@blocksuite2/contracts'
import type { Session, UpdateCheck } from '../shared/types'
import type { ReverseProxyConfig, ReverseProxyStatus } from '../shared/reverseProxy'
import type { CaptureConfig } from '../shared/capture'
import type { Diagnosis, DiagnoseResult } from '../shared/diagnostics'
import type { DestinationStatus } from '../shared/mcping'
import type { GeoLocation } from '../shared/geo'
import type { AppLogEntry } from '../shared/appLog'
import type { InjectLog } from '../shared/modinjectInjectLog'
import type { ModinjectSettings } from '../shared/modinjectSettings'
import { unwrapIpcError } from './ipcError'

// Every channel goes through this instead of calling `ipcRenderer.invoke`
// directly, so a rejection always carries the handler's original message
// rather than Electron's `Error invoking remote method '<channel>': ...` text.
async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  try {
    return await ipcRenderer.invoke(channel, ...args)
  } catch (err) {
    throw unwrapIpcError(err)
  }
}

const api = {
  auth: {
    login: (): Promise<Session> => invoke('auth:login'),
    logout: (): Promise<void> => invoke('auth:logout'),
    getSession: (): Promise<Session | null> => invoke('auth:getSession'),
    onInvalidated: (cb: () => void): (() => void) => {
      const handler = (): void => cb()
      ipcRenderer.on('auth:invalidated', handler)
      return () => { ipcRenderer.removeListener('auth:invalidated', handler) }
    }
  },
  me: {
    get: (): Promise<MeResponse> => invoke('me:get')
  },
  wildcard: {
    claim: (label: string): Promise<WildcardDto> => invoke('wildcard:claim', label)
  },
  reverseProxy: {
    getConfig: (): Promise<ReverseProxyConfig | null> => invoke('reverseProxy:getConfig'),
    saveConfig: (cfg: ReverseProxyConfig): Promise<void> => invoke('reverseProxy:saveConfig', cfg),
    goOnline: (): Promise<void> => invoke('reverseProxy:goOnline'),
    goOffline: (): Promise<void> => invoke('reverseProxy:goOffline'),
    status: (): Promise<ReverseProxyStatus> => invoke('reverseProxy:status'),
    pingDestination: (host: string, port: number): Promise<DestinationStatus> =>
      invoke('reverseProxy:pingDestination', host, port),
    chooseIcon: (): Promise<string | null> => invoke('reverseProxy:chooseIcon'),
    kickPlayer: (playerUuid: string): Promise<void> => invoke('reverseProxy:kickPlayer', playerUuid),
    onStatus: (cb: (s: ReverseProxyStatus) => void): (() => void) => {
      const handler = (_e: unknown, s: ReverseProxyStatus): void => cb(s)
      ipcRenderer.on('reverseProxy:status:changed', handler)
      return () => { ipcRenderer.removeListener('reverseProxy:status:changed', handler) }
    }
  },
  net: {
    checkConnectivity: (): Promise<boolean> => invoke('net:checkConnectivity')
  },
  updates: {
    check: (): Promise<UpdateCheck> => invoke('updates:check'),
    onUpdating: (cb: () => void): (() => void) => {
      const handler = (): void => cb()
      ipcRenderer.on('updates:updating', handler)
      return () => { ipcRenderer.removeListener('updates:updating', handler) }
    },
    onProgress: (cb: (percent: number) => void): (() => void) => {
      const handler = (_e: unknown, p: number): void => cb(p)
      ipcRenderer.on('updates:progress', handler)
      return () => { ipcRenderer.removeListener('updates:progress', handler) }
    }
  },
  app: {
    getVersion: (): Promise<string> => invoke('app:getVersion'),
    getLogs: (): Promise<AppLogEntry[]> => invoke('app:getLogs'),
    onLog: (cb: (e: AppLogEntry) => void): (() => void) => {
      const handler = (_e: unknown, entry: AppLogEntry): void => cb(entry)
      ipcRenderer.on('app:log', handler)
      return () => { ipcRenderer.removeListener('app:log', handler) }
    }
  },
  diagnose: {
    run: (dest?: { destinationHost: string; destinationPort: number }): Promise<DiagnoseResult> => invoke('diagnose:run', dest),
    copyReport: (d: Diagnosis | null): Promise<void> => invoke('diagnose:copyReport', d),
    onEvent: (cb: (d: Diagnosis) => void): (() => void) => {
      const handler = (_e: unknown, d: Diagnosis): void => cb(d)
      ipcRenderer.on('diagnose:event', handler)
      return () => { ipcRenderer.removeListener('diagnose:event', handler) }
    }
  },
  modinject: {
    inject: (opts: { carrierPath: string; outPath: string; label: string | null; version?: string; requireConsent: boolean }): Promise<{ outPath: string; tokenId: string; payloadVersion: string; carrierName: string }> =>
      invoke('modinject:inject', opts),
    inspectCarrier: (carrierPath: string): Promise<{ autoVersion: string | null; availableVersions: string[] }> =>
      invoke('modinject:inspectCarrier', carrierPath),
    onEvent: (cb: (e: CaptureEventDto) => void): (() => void) => {
      const handler = (_e: unknown, ev: CaptureEventDto): void => cb(ev)
      ipcRenderer.on('modinject:event', handler)
      return () => { ipcRenderer.removeListener('modinject:event', handler) }
    },
    onLive: (cb: (e: LivePositionDto | LiveFrameDto) => void): (() => void) => {
      const isLive = (e: unknown): e is LivePositionDto | LiveFrameDto => {
        const kind = (e as { kind?: unknown } | null)?.kind
        return kind === 'position' || kind === 'watch_frame'
      }
      const handler = (_e: unknown, ev: unknown): void => { if (isLive(ev)) cb(ev) }
      ipcRenderer.on('modinject:event', handler)
      return () => { ipcRenderer.removeListener('modinject:event', handler) }
    },
    getHistory: (): Promise<CaptureEventDto[]> => invoke('modinject:getHistory'),
    getPresence: (): Promise<Array<{ playerUuid: string; username: string; playerIp: string | null; skin: string | null }>> => invoke('modinject:getPresence'),
    getClient: (playerUuid: string): Promise<ClientSnapshotDto | null> => invoke('modinject:getClient', playerUuid),
    clear: (playerUuid?: string | null): Promise<void> => invoke('modinject:clear', playerUuid ?? null),
    command: (playerUuid: string, action: CommandAction, params: CommandParams): Promise<ModinjectCommandResponse> => invoke('modinject:command', playerUuid, action, params),
    listTokens: (): Promise<ModinjectTokenSummary[]> => invoke('modinject:listTokens'),
    revokeToken: (id: string): Promise<void> => invoke('modinject:revokeToken', id),
    getViewPolicy: (): Promise<CaptureConfig> => invoke('modinject:getViewPolicy'),
    saveViewPolicy: (cfg: CaptureConfig): Promise<void> => invoke('modinject:saveViewPolicy', cfg),
    chooseCarrier: (): Promise<string | null> => invoke('modinject:chooseCarrier'),
    chooseOutput: (suggestedName?: string): Promise<string | null> => invoke('modinject:chooseOutput', suggestedName),
    getInjectLog: (): Promise<InjectLog> => invoke('modinject:getInjectLog'),
    forgetToken: (tokenId: string): Promise<void> => invoke('modinject:forgetToken', tokenId),
    getSettings: (): Promise<ModinjectSettings> => invoke('modinject:getSettings'),
    saveSettings: (s: ModinjectSettings): Promise<void> => invoke('modinject:saveSettings', s)
  },
  artifacts: {
    ensure: (): Promise<void> => invoke('artifacts:ensure')
  },
  capture: {
    start: (): Promise<void> => invoke('capture:start'),
    stop: (): Promise<void> => invoke('capture:stop'),
    onEvent: (cb: (e: CaptureEventDto) => void): (() => void) => {
      const handler = (_e: unknown, ev: CaptureEventDto): void => cb(ev)
      ipcRenderer.on('capture:event', handler)
      return () => { ipcRenderer.removeListener('capture:event', handler) }
    },
    getHistory: (): Promise<CaptureEventDto[]> => invoke('capture:getHistory'),
    clearHistory: (): Promise<void> => invoke('capture:clearHistory'),
    clearPlayer: (playerUuid: string): Promise<void> => invoke('capture:clearPlayer', playerUuid),
    geolocate: (ip: string): Promise<GeoLocation | null> => invoke('capture:geolocate', ip),
    resolveSkin: (uuid: string): Promise<string | null> => invoke('capture:resolveSkin', uuid),
    getConfig: (): Promise<CaptureConfig> => invoke('capture:getConfig'),
    saveConfig: (cfg: CaptureConfig): Promise<void> => invoke('capture:saveConfig', cfg)
  }
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
