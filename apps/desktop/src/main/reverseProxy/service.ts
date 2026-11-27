import type { TunnelStatus } from '@blocksuite2/contracts'
import { DEFAULT_KICK_MESSAGE, type ReverseProxyConfig, type ReverseProxyStatus } from '../../shared/reverseProxy'
import { renderVelocityConfig } from '../velocity/tomlConfig'
import type { createVelocityService } from '../velocity/velocityService'
import { diagnosis, type Diagnosis, type DiagnosisCode } from '../../shared/diagnostics'
import { createLogParser } from '../velocity/logParser'
import { classifyError } from '../diagnose/classifyError'

type Velocity = ReturnType<typeof createVelocityService>

// The real tunnelService (apps/desktop/src/main/tunnel/tunnelService.ts) does
// not yet expose `onStatus` — only `goOnline`/`goOffline`/`status`. This
// orchestrator needs to observe tunnel status changes (to reflect
// connecting/reconnecting/online/offline into ReverseProxyStatus), so it
// depends on a structural interface that is a superset of the real service
// rather than importing its concrete `ReturnType`. Wiring (Task 7) is
// responsible for supplying something that satisfies this shape — e.g. by
// extending tunnelService with an onStatus emitter, or adapting it.
interface Tunnel {
  goOnline(): Promise<void>
  goOffline(): Promise<void>
  status(): TunnelStatus
  onStatus(cb: (s: TunnelStatus) => void): () => void
}

export function createReverseProxyService(deps: {
  velocity: Velocity
  tunnel: Tunnel
  preparePlugin: (cfg: ReverseProxyConfig) => Promise<void>
  writeFiles: (files: { toml: string; secret: string | null }) => void
  loadConfig: () => Promise<ReverseProxyConfig | null>
  bindPort: number
  // Resolve the destination host to something Velocity accepts (e.g. an IP for an
  // underscore hostname). Defaults to identity so tests need not provide it.
  resolveDestinationHost?: (host: string) => Promise<string>
  // Player rejections and proxy errors read from Velocity's log while running.
  onRuntimeDiagnosis?: (d: Diagnosis) => void
}) {
  const resolveDestinationHost = deps.resolveDestinationHost ?? (async (h: string) => h)
  let status: ReverseProxyStatus = { state: 'offline' }
  const listeners = new Set<(s: ReverseProxyStatus) => void>()
  const emit = (next: ReverseProxyStatus): void => { status = next; for (const l of listeners) l(status) }

  let online = false
  let died = false

  // Velocity's log explains its own startup failures (port in use, config
  // rejected) better than the "exited before ready" the service throws, so
  // those are kept as a hint for classifyError; everything else is a runtime
  // diagnosis for the UI.
  let startupHint: Diagnosis | null = null
  const STARTUP = new Set<DiagnosisCode>(['LOCAL_PORT_IN_USE', 'VELOCITY_CONFIG_INVALID'])
  const parser = createLogParser((d) => {
    if (STARTUP.has(d.code) && !online) { startupHint = d; return }
    deps.onRuntimeDiagnosis?.(d)
  })
  // An ERROR followed by silence would otherwise wait for the next log line.
  const IDLE_FLUSH_MS = 1500
  let idle: ReturnType<typeof setTimeout> | null = null
  deps.velocity.onLine((l) => {
    parser.line(l)
    if (idle) clearTimeout(idle)
    idle = setTimeout(() => { idle = null; parser.flush() }, IDLE_FLUSH_MS)
  })
  const fail = (err: unknown): Diagnosis => classifyError(err, startupHint)

  // A Velocity exit while we believe we are online is a crash: reflect it and
  // drop the now-useless tunnel.
  deps.velocity.onExit(() => {
    parser.flush()
    died = true
    if (!online) return
    online = false
    void deps.tunnel.goOffline().catch(() => { /* best effort */ })
    emit({ state: 'error', message: 'Velocity stopped unexpectedly', diagnosis: diagnosis('VELOCITY_CRASH') })
  })

  // While online, surface tunnel reconnection as "starting" and a terminal
  // tunnel-offline as error/offline.
  deps.tunnel.onStatus((s: TunnelStatus) => {
    if (!online) return
    if (s.state === 'online') emit({ state: 'online' })
    else if (s.state === 'connecting' || s.state === 'reconnecting') {
      emit(s.code ? { state: 'starting', message: s.message, diagnosis: diagnosis(s.code) } : { state: 'starting', message: s.message })
    } else if (s.state === 'offline') {
      online = false
      void deps.velocity.stop().catch(() => { /* best effort */ })
      emit(s.message
        ? { state: 'error', message: s.message, diagnosis: s.code ? diagnosis(s.code) : diagnosis('UNKNOWN', { detail: s.message }) }
        : { state: 'offline' })
    }
  })

  return {
    async goOnline(): Promise<void> {
      startupHint = null
      const cfg = await deps.loadConfig()
      if (!cfg) { emit({ state: 'error', message: 'no destination configured', diagnosis: diagnosis('DEST_NOT_CONFIGURED') }); throw new Error('no destination configured') }
      if (!cfg.destinationHost || cfg.destinationPort < 1 || cfg.destinationPort > 65535) {
        emit({ state: 'error', message: 'invalid destination', diagnosis: diagnosis('DEST_INVALID') })
        throw new Error('invalid destination')
      }
      try {
        await deps.preparePlugin(cfg)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'plugin setup failed'
        emit({ state: 'error', message, diagnosis: fail(err) })
        throw err instanceof Error ? err : new Error(message)
      }
      died = false
      emit({ state: 'starting', message: 'Starting Velocity…' })
      try {
        const destinationHost = await resolveDestinationHost(cfg.destinationHost)
        deps.writeFiles(renderVelocityConfig({ ...cfg, destinationHost }, { bindPort: deps.bindPort }))
        await deps.velocity.start()
      } catch (err) {
        await deps.velocity.stop().catch(() => { /* best effort */ })
        const message = err instanceof Error ? err.message : 'Velocity failed to start'
        emit({ state: 'error', message, diagnosis: fail(err) })
        throw err instanceof Error ? err : new Error(message)
      }
      emit({ state: 'starting', message: 'Opening tunnel…' })
      try {
        await deps.tunnel.goOnline()
      } catch (err) {
        await deps.velocity.stop().catch(() => { /* best effort */ })
        const message = err instanceof Error ? err.message : 'tunnel failed to open'
        emit({ state: 'error', message, diagnosis: fail(err) })
        throw err instanceof Error ? err : new Error(message)
      }
      if (died) {
        await deps.tunnel.goOffline().catch(() => { /* best effort */ })
        await deps.velocity.stop().catch(() => { /* best effort */ })
        emit({ state: 'error', message: 'Velocity stopped unexpectedly', diagnosis: diagnosis('VELOCITY_CRASH') })
        throw new Error('Velocity stopped unexpectedly')
      }
      online = true
      emit({ state: 'online' })
    },
    async goOffline(): Promise<void> {
      online = false
      await deps.tunnel.goOffline().catch(() => { /* best effort */ })
      await deps.velocity.stop().catch(() => { /* best effort */ })
      if (idle) { clearTimeout(idle); idle = null }
      parser.flush()
      emit({ state: 'offline' })
    },
    // Kick a player from the running proxy with the configured message. Drives
    // the plugin's `bskick` console command over Velocity's stdin.
    async kickPlayer(playerUuid: string): Promise<void> {
      if (!online) throw new Error('reverse proxy is offline')
      if (!/^[0-9a-fA-F-]{32,36}$/.test(playerUuid)) throw new Error('invalid player id')
      const cfg = await deps.loadConfig()
      const reason = ((cfg?.kickMessage ?? '').trim() || DEFAULT_KICK_MESSAGE).replace(/[\r\n]+/g, ' ')
      const ok = deps.velocity.sendConsole(`bskick ${playerUuid} ${reason}`)
      if (!ok) throw new Error('Velocity is not accepting console commands')
    },
    status(): ReverseProxyStatus { return status },
    onStatus(cb: (s: ReverseProxyStatus) => void): () => void { listeners.add(cb); return () => listeners.delete(cb) }
  }
}
