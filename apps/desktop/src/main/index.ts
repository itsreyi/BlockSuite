import { app, shell, BrowserWindow, Menu, net, ipcMain } from 'electron'
import { spawn } from 'node:child_process'
import { lookup as dnsLookup } from 'node:dns/promises'
import { externalUrlAllowed } from './services/externalLinks'
import { execFile } from 'node:child_process'
import { basename, dirname } from 'node:path'
import { CATALOGUE, type Diagnosis } from '../shared/diagnostics'
import { createLocalChecks, type DiagnoseDeps } from './diagnose/runDiagnosis'
import { runLoginProbe } from './diagnose/loginProbe'
import { pingDestination } from './mcping/serverListPing'
import { join } from 'path'
import { registerIpc } from './ipc'
import { loadDesktopConfig } from './config'
import { createAuthService, type SessionStore } from './auth/authService'
import { createApiClient } from './api/client'
import { createTunnelClient } from './tunnel/client'
import { createTunnelService } from './tunnel/tunnelService'
import { createVelocityService, type Spawner } from './velocity/velocityService'
import { createPluginSetup } from './velocity/pluginSetup'
import { createReverseProxyService } from './reverseProxy/service'
import { saveVelocityFiles } from './velocity/files'
import { loadReverseProxyConfig } from './services/reverseProxyConfig'
import { loadCaptureConfig } from './services/captureConfig'
import { saveStored, loadStored, clearStored } from './services/session'
import { createArtifactService } from './services/artifactService'
import { createCaptureStream } from './capture/captureStream'
import { createCaptureStore } from './capture/captureStore'
import { createAppLog } from './appLog'
import { resolveJavaBin } from './services/javaBin'
import { resolveDestinationHost } from './velocity/resolveHost'
import { createInjectorService } from './modinject/injectorService'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { checkForUpdates } from './services/updates'

// Shared by every push from main to every renderer window (reverse-proxy
// status changes, capture events, session invalidation) so there's a single
// place that knows how "broadcast to all windows" works.
function broadcast(channel: string, payload?: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload)
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 832,
    minWidth: 1024,
    minHeight: 700,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })
  // Links (Troubleshooting guide, Discord) open in the system browser, only for
  // allowlisted hosts; a link never opens a new Electron window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (externalUrlAllowed(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  // No native application menu (File/Edit/View/Window) — the app has its own chrome.
  Menu.setApplicationMenu(null)
  // App log buffer (mirrors console) for the renderer's Logs -> App tab.
  const appLog = createAppLog()
  appLog.onEntry((e) => broadcast('app:log', e))
  const config = loadDesktopConfig(process.env, { isPackaged: app.isPackaged })
  appLog.log('info', `BlockSuite starting (control plane ${config.controlPlaneUrl})`)
  const sessionStore: SessionStore = { save: saveStored, load: loadStored, clear: clearStored }
  const openBrowser = (url: string): void => { void shell.openExternal(url) }
  // A single ApiClient shared by the whole main process. Its token getter
  // closes over authService, which is only assigned below -- but that's fine
  // since the getter isn't called until a request actually goes out, by which
  // point authService exists. authService in turn takes this same client for
  // its own logout() call, instead of building a second instance of its own.
  let authService!: ReturnType<typeof createAuthService>
  const api = createApiClient(config.controlPlaneUrl, () => authService.token())
  authService = createAuthService({ config, openBrowser, sessionStore, api })

  const artifactService = createArtifactService({
    api: { getArtifactManifest: () => api.getArtifactManifest(), downloadArtifact: (p) => api.downloadArtifact(p) },
    cacheRoot: join(app.getPath('userData'), 'artifacts')
  })

  const injectorService = createInjectorService({
    api,
    artifactService,
    controlPlaneUrl: config.controlPlaneUrl,
    readFile: async (p) => new Uint8Array(await readFile(p)),
    writeFileAtomic: async (p, bytes) => { await writeFile(p + '.tmp', bytes); await rename(p + '.tmp', p) }
  })

  const velocityDir = join(app.getPath('userData'), 'velocity')
  const tunnelClient = createTunnelClient({
    relayAddr: config.relayAddr,
    mcTarget: `127.0.0.1:${config.velocityPort}`, // tunnel now targets Velocity
    getToken: () => api.getTunnelToken()
  })
  const tunnelService = createTunnelService({ tunnel: tunnelClient })
  const velocity = createVelocityService({
    spawn: spawn as unknown as Spawner,
    javaBin: resolveJavaBin({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath }),
    resolveJar: () => artifactService.pathFor('velocity'),
    cwd: velocityDir
  })
  const pluginSetup = createPluginSetup({
    api: { getIngestToken: () => api.getIngestToken() },
    resolvePluginJar: () => artifactService.pathFor('plugin'),
    getCaptureConfig: () => loadCaptureConfig(),
    ensureViaJars: async () => {
      const out: { id: string; path: string }[] = []
      for (const id of ['viaversion', 'viabackwards']) {
        try {
          await artifactService.ensureArtifacts([id])
          const p = artifactService.pathFor(id)
          if (p) out.push({ id, path: p })
        } catch { /* best-effort: Via not published — skip */ }
      }
      return out
    },
    velocityDir,
    controlPlaneUrl: config.controlPlaneUrl
  })
  // Runtime diagnoses (players refused by the destination, proxy errors) go to
  // the renderer as events and to the app log.
  const reportDiagnosis = (d: Diagnosis): void => {
    broadcast('diagnose:event', d)
    appLog.log(d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warn' : 'info',
      `${d.player ? `${d.player}: ` : ''}${CATALOGUE[d.code].title}${d.detail ? ` (${d.detail})` : ''}`)
  }
  const diagnoseDeps: DiagnoseDeps = {
    lookup: async (host) => { await dnsLookup(host) },
    ping: (h, p, o) => pingDestination(h, p, { ...o, timeoutMs: 3000 }),
    probe: runLoginProbe,
    localChecks: createLocalChecks({
      velocityPort: config.velocityPort,
      proxyRunning: () => velocity.running(),
      artifactPath: (id) => artifactService.pathFor(id)
    })
  }
  // Versions for Copy report: artifacts live under <id>/<version>/<file>.
  const javaBin = resolveJavaBin({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath })
  const componentVersions = async (): Promise<Record<string, string>> => {
    const out: Record<string, string> = {}
    for (const id of ['velocity', 'plugin', 'viaversion']) {
      const p = artifactService.pathFor(id)
      if (p) out[id] = basename(dirname(p))
    }
    out.java = await new Promise<string>((resolve) => {
      execFile(javaBin, ['-version'], { timeout: 3000 }, (err, _stdout, stderr) => {
        resolve(err ? `unavailable (${err.message.split('\n')[0]})` : (stderr.split('\n')[0] ?? '').trim() || 'unknown')
      })
    })
    return out
  }
  const reverseProxyService = createReverseProxyService({
    velocity,
    tunnel: tunnelService,
    preparePlugin: (cfg) => pluginSetup.prepare(cfg),
    writeFiles: (files) => saveVelocityFiles(velocityDir, files),
    loadConfig: loadReverseProxyConfig,
    bindPort: config.velocityPort,
    resolveDestinationHost,
    onRuntimeDiagnosis: reportDiagnosis
  })
  reverseProxyService.onStatus((s) => {
    broadcast('reverseProxy:status:changed', s)
    appLog.log(s.state === 'error' ? 'error' : 'info', `Reverse proxy: ${s.state}${s.message ? ` — ${s.message}` : ''}`)
  })

  // Subscribes to the control plane's realtime capture feed (GET
  // /ingest/stream, session bearer) while signed in, and pushes each event to
  // every renderer window over 'capture:event'. Started at boot 'ready' and
  // stopped on logout/401 (see BootGate.tsx and ipc/index.ts); reconnects
  // with backoff on its own (see capture/captureStream.ts).
  // Persists the captured feed so it survives app restarts (replayed by the
  // renderer via 'capture:getHistory'); cleared on logout for a fresh account.
  const captureStore = createCaptureStore({ dir: join(app.getPath('userData'), 'capture') })

  // Shared SSE opener (Electron `net`) used by both owner capture streams.
  const openSse: import('./capture/captureStream').StreamOpener = ({ url, token, onChunk, onStatus, onClose }) => {
    const request = net.request({ method: 'GET', url })
    request.setHeader('authorization', `Bearer ${token}`)
    let ended = false
    const end = (): void => { if (!ended) { ended = true; onClose() } }
    request.on('response', (res) => {
      onStatus(res.statusCode)
      res.on('data', (c: Buffer) => onChunk(c.toString('utf8')))
      res.on('end', end)
      res.on('error', end)
    })
    request.on('error', () => { onStatus(0); end() })
    request.end()
    return () => { try { request.abort() } catch { /* noop */ } }
  }

  const captureStream = createCaptureStream({
    open: openSse,
    controlPlaneUrl: config.controlPlaneUrl,
    getToken: () => authService.token(),
    onEvent: (e) => { captureStore.append(e); broadcast('capture:event', e) },
    onUnauthorized: () => {
      void reverseProxyService.goOffline()
        .catch(() => { /* best effort */ })
        .finally(() => { captureStore.clear(); void authService.invalidate(); broadcast('auth:invalidated') })
    }
  })

  // Second owner stream for the Mod Injector tab: same machinery, pointed at
  // /modinject/live, pushed to the renderer on a DISTINCT channel so it never
  // cross-feeds the Reverse Proxy tab. No local store — unlike the RP feed,
  // mod-injector history lives on the server (events are captured while the app
  // is closed), so the tab fetches it via 'modinject:getHistory'. A 401 here is
  // handled by the RP stream's onUnauthorized above; this one just lets the
  // stream reconnect/stop with the shared session lifecycle.
  const modinjectStream = createCaptureStream({
    open: openSse,
    controlPlaneUrl: config.controlPlaneUrl,
    getToken: () => authService.token(),
    path: '/modinject/live',
    onEvent: (e) => broadcast('modinject:event', e),
    onUnauthorized: () => { /* RP stream drives session invalidation; nothing to do here */ }
  })

  // Velocity is a child `java` process this app spawns; Electron quitting
  // does not stop it on its own. Intercept the first quit, tear the reverse
  // proxy (and with it Velocity) down, then let the quit through -- guarded
  // by `quitting` so the `app.quit()` this triggers doesn't re-enter and
  // loop, and so a second quit request while teardown is in flight just
  // falls through instead of firing goOffline() twice.
  let quitting = false
  app.on('before-quit', (e) => {
    if (quitting) return
    e.preventDefault()
    quitting = true
    void reverseProxyService.goOffline().finally(() => { captureStore.flush(); app.quit() })
  })

  registerIpc({ authService, api, reverseProxyService, controlPlaneUrl: config.controlPlaneUrl, artifactService, injectorService, captureStream, modinjectStream, captureStore, appLog, diagnoseDeps, velocityTail: () => velocity.tail(), componentVersions })
  // Auto-update check (electron-updater); needs app.isPackaged + broadcast, both
  // of which live here rather than in registerIpc.
  ipcMain.handle('updates:check', () =>
    checkForUpdates({
      isPackaged: app.isPackaged,
      onUpdating: () => broadcast('updates:updating'),
      onProgress: (p) => broadcast('updates:progress', p)
    }))
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
