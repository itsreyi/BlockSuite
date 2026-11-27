import { createServer } from 'node:net'
import { diagnosis, stepStatus, overallVerdict, type Diagnosis, type DiagnoseResult, type DiagnoseStep, type DiagnoseStepId } from '../../shared/diagnostics'
import type { ForwardingMode } from '../../shared/reverseProxy'
import type { pingDestination } from '../mcping/serverListPing'
import type { runLoginProbe } from './loginProbe'
import { loginVerdict } from './verdict'

export interface DiagnoseDeps {
  lookup: (host: string) => Promise<void>
  ping: typeof pingDestination
  probe: typeof runLoginProbe
  localChecks: () => Promise<Diagnosis[]>
}

const BEDROCK_PORT = 19132
const step = (id: DiagnoseStepId, diagnoses: Diagnosis[]): DiagnoseStep => ({ id, status: stepStatus(diagnoses), diagnoses })
const skipped = (id: DiagnoseStepId): DiagnoseStep => ({ id, status: 'skipped', diagnoses: [] })

const DNS_UNREACHABLE = new Set(['EAI_AGAIN', 'EAI_FAIL', 'ETIMEDOUT', 'ECONNREFUSED'])

function lookupWithTimeout(deps: DiagnoseDeps, host: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('DNS lookup timed out'), { code: 'ETIMEDOUT' })), ms)
    deps.lookup(host).then(() => { clearTimeout(t); resolve() }, (e) => { clearTimeout(t); reject(e) })
  })
}

export async function runDiagnosis(
  cfg: { destinationHost: string; destinationPort: number; forwardingMode: ForwardingMode; forwardingSecret?: string | null },
  deps: DiagnoseDeps,
  opts: { lookupTimeoutMs?: number } = {}
): Promise<DiagnoseResult> {
  const local = await deps.localChecks()
  const validDest = cfg.destinationHost.trim() !== '' && Number.isInteger(cfg.destinationPort) && cfg.destinationPort >= 1 && cfg.destinationPort <= 65535
  if (!validDest) local.push(diagnosis('DEST_INVALID', { detail: `${cfg.destinationHost}:${cfg.destinationPort}` }))
  if (cfg.forwardingMode !== 'none' && !cfg.forwardingSecret) local.push(diagnosis('FORWARDING_SECRET_MISSING'))
  const steps: DiagnoseStep[] = [step('local', local)]
  if (!validDest) {
    for (const id of ['dns', 'connect', 'minecraft', 'login'] as DiagnoseStepId[]) steps.push(skipped(id))
    return { steps, verdict: overallVerdict(steps) }
  }
  const finish = (rest: DiagnoseStepId[]): DiagnoseResult => {
    for (const id of rest) steps.push(skipped(id))
    return { steps, verdict: overallVerdict(steps) }
  }
  const { destinationHost: host, destinationPort: port } = cfg

  try { await lookupWithTimeout(deps, host, opts.lookupTimeoutMs ?? 3000); steps.push(step('dns', [])) }
  catch (err) {
    const code = DNS_UNREACHABLE.has((err as NodeJS.ErrnoException)?.code ?? '') ? 'HOST_UNREACHABLE' : 'DNS_NOT_FOUND'
    steps.push(step('dns', [diagnosis(code, { detail: (err as Error).message })]))
    return finish(['connect', 'minecraft', 'login'])
  }

  const ping = await deps.ping(host, port)
  if (!ping.reachable && ping.errorKind === 'closed') {
    // Connected, but the server closed the status check without a word (status
    // replies off, a protection service in front). Not proof of a problem: let
    // the login check decide.
    steps.push(step('connect', []), step('minecraft', [diagnosis('STATUS_HIDDEN', { detail: ping.error ?? undefined })]))
    const outcome = await deps.probe(host, port, null)
    steps.push(step('login', loginVerdict(outcome, cfg.forwardingMode)))
    return { steps, verdict: overallVerdict(steps) }
  }
  if (!ping.reachable) {
    const detail = ping.error ?? undefined
    if (port === BEDROCK_PORT) { steps.push(step('connect', [diagnosis('BEDROCK_SUSPECTED', { detail })])); return finish(['minecraft', 'login']) }
    if (ping.errorKind === 'not-minecraft') {
      steps.push(step('connect', []), step('minecraft', [diagnosis('NOT_MINECRAFT', { detail })]))
      return finish(['login'])
    }
    const code = ping.errorKind === 'dns' ? 'DNS_NOT_FOUND'
      : ping.errorKind === 'refused' ? 'CONN_REFUSED'
      : ping.errorKind === 'unreachable' ? 'HOST_UNREACHABLE'
      : 'CONN_TIMEOUT'
    steps.push(step('connect', [diagnosis(code, { detail })]))
    return finish(['minecraft', 'login'])
  }
  steps.push(step('connect', []))
  if (ping.modded) { steps.push(step('minecraft', [diagnosis('MODDED_SERVER')])); return finish(['login']) }
  steps.push(step('minecraft', []))

  const outcome = await deps.probe(host, port, ping.protocol ?? null)
  steps.push(step('login', loginVerdict(outcome, cfg.forwardingMode)))
  return { steps, verdict: overallVerdict(steps) }
}

// Port + installed components. Skips the port check while our own proxy holds it.
export function createLocalChecks(deps: { velocityPort: number; proxyRunning: () => boolean; artifactPath: (id: string) => string | null }) {
  return async (): Promise<Diagnosis[]> => {
    const out: Diagnosis[] = []
    if (!deps.proxyRunning()) {
      const free = await new Promise<boolean>((resolve) => {
        const s = createServer()
        s.once('error', () => resolve(false))
        s.listen(deps.velocityPort, '127.0.0.1', () => s.close(() => resolve(true)))
      })
      if (!free) out.push(diagnosis('LOCAL_PORT_IN_USE', { detail: `127.0.0.1:${deps.velocityPort}` }))
    }
    for (const id of ['velocity', 'plugin']) if (!deps.artifactPath(id)) out.push(diagnosis('ARTIFACT_MISSING', { detail: id }))
    return out
  }
}
