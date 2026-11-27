import { describe, it, expect, vi } from 'vitest'
import { runDiagnosis, type DiagnoseDeps } from '../../src/main/diagnose/runDiagnosis'
import { diagnosis } from '../../src/shared/diagnostics'

const okPing = { reachable: true, latencyMs: 5, motd: '', motdRuns: [], playersOnline: 0, playersMax: 1, favicon: null, version: '1.21', error: null, errorKind: null, protocol: 767, modded: false }
const cfg = { destinationHost: 'mc.example', destinationPort: 25565, forwardingMode: 'none' as const }
const deps = (over: Partial<DiagnoseDeps> = {}): DiagnoseDeps => ({
  lookup: vi.fn(async () => {}),
  ping: vi.fn(async () => okPing),
  probe: vi.fn(async () => ({ kind: 'accepted' as const })),
  localChecks: vi.fn(async () => []),
  ...over
})
const statuses = (r: Awaited<ReturnType<typeof runDiagnosis>>): string => r.steps.map((s) => `${s.id}:${s.status}`).join(' ')

describe('runDiagnosis', () => {
  it('all green', async () => {
    const r = await runDiagnosis(cfg, deps())
    expect(statuses(r)).toBe('local:ok dns:ok connect:ok minecraft:ok login:ok')
    expect(r.verdict).toBe('ok')
  })
  it('stops after a DNS failure', async () => {
    const d = deps({ lookup: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'ENOTFOUND' }) }) })
    const r = await runDiagnosis(cfg, d)
    expect(statuses(r)).toBe('local:ok dns:error connect:skipped minecraft:skipped login:skipped')
    expect(r.steps[1]!.diagnoses[0]!.code).toBe('DNS_NOT_FOUND')
    expect(d.ping).not.toHaveBeenCalled()
  })
  it('maps a refused ping to the connect step', async () => {
    const r = await runDiagnosis(cfg, deps({ ping: vi.fn(async () => ({ ...okPing, reachable: false, errorKind: 'refused' as const, error: 'ECONNREFUSED' })) }))
    expect(statuses(r)).toBe('local:ok dns:ok connect:error minecraft:skipped login:skipped')
    expect(r.steps[2]!.diagnoses[0]!.code).toBe('CONN_REFUSED')
  })
  it('maps a non-Minecraft answer to the minecraft step, and port 19132 to Bedrock', async () => {
    const nm = deps({ ping: vi.fn(async () => ({ ...okPing, reachable: false, errorKind: 'not-minecraft' as const, error: 'bad' })) })
    expect((await runDiagnosis(cfg, nm)).steps[3]!.diagnoses[0]!.code).toBe('NOT_MINECRAFT')
    const bedrock = await runDiagnosis({ ...cfg, destinationPort: 19132 }, deps({ ping: vi.fn(async () => ({ ...okPing, reachable: false, errorKind: 'timeout' as const, error: 'timeout' })) }))
    expect(bedrock.steps[2]!.diagnoses[0]!.code).toBe('BEDROCK_SUSPECTED')
  })
  it('flags a Forge server from the status ping without probing', async () => {
    const d = deps({ ping: vi.fn(async () => ({ ...okPing, modded: true })) })
    const r = await runDiagnosis(cfg, d)
    expect(r.steps[3]!.diagnoses[0]!.code).toBe('MODDED_SERVER')
    expect(r.verdict).toBe('error')
  })
  it('passes the reported protocol to the probe and folds its verdict in', async () => {
    const d = deps({ probe: vi.fn(async () => ({ kind: 'online-mode' as const })) })
    const r = await runDiagnosis(cfg, d)
    expect(d.probe).toHaveBeenCalledWith('mc.example', 25565, 767)
    expect(statuses(r)).toBe('local:ok dns:ok connect:ok minecraft:ok login:error')
    expect(r.verdict).toBe('error')
  })
  it('a whitelisted server is not an error', async () => {
    const r = await runDiagnosis(cfg, deps({ probe: vi.fn(async () => ({ kind: 'disconnect' as const, reason: '{"translate":"multiplayer.disconnect.not_whitelisted"}' })) }))
    expect(r.verdict).toBe('ok')
    expect(r.steps[4]!.diagnoses[0]!.code).toBe('NOT_WHITELISTED')
  })
  it('an inconclusive probe yields a warning verdict', async () => {
    const r = await runDiagnosis(cfg, deps({ probe: vi.fn(async () => ({ kind: 'inconclusive' as const, detail: 't' })) }))
    expect(r.verdict).toBe('warning')
  })
  it('includes local-check failures', async () => {
    const r = await runDiagnosis(cfg, deps({ localChecks: vi.fn(async () => [diagnosis('LOCAL_PORT_IN_USE')]) }))
    expect(statuses(r).startsWith('local:error')).toBe(true)
    expect(r.verdict).toBe('error')
  })
})

describe('runDiagnosis edge cases (review fixes)', () => {
  it('a status check the server closes is a warning and the login probe still runs', async () => {
    const d = deps({ ping: vi.fn(async () => ({ ...okPing, reachable: false, errorKind: 'closed' as const, error: 'connection closed', protocol: null })) })
    const r = await runDiagnosis(cfg, d)
    expect(statuses(r)).toBe('local:ok dns:ok connect:ok minecraft:warning login:ok')
    expect(r.steps[3]!.diagnoses[0]!.code).toBe('STATUS_HIDDEN')
    expect(d.probe).toHaveBeenCalledWith('mc.example', 25565, null)
    expect(r.verdict).toBe('warning')
  })
  it('an invalid destination is DEST_INVALID before any network step', async () => {
    for (const bad of [{ ...cfg, destinationHost: ' ' }, { ...cfg, destinationPort: 0 }, { ...cfg, destinationPort: 70000 }, { ...cfg, destinationPort: Number.NaN }]) {
      const d = deps()
      const r = await runDiagnosis(bad, d)
      expect(r.steps[0]!.diagnoses.map((x) => x.code)).toContain('DEST_INVALID')
      expect(d.lookup).not.toHaveBeenCalled()
      expect(r.verdict).toBe('error')
    }
  })
  it('Modern or Legacy forwarding without a secret is a setup error', async () => {
    const r = await runDiagnosis({ ...cfg, forwardingMode: 'modern', forwardingSecret: null }, deps())
    expect(r.steps[0]!.diagnoses.map((x) => x.code)).toContain('FORWARDING_SECRET_MISSING')
    expect(r.verdict).toBe('error')
  })
  it('no network during DNS (EAI_AGAIN) is unreachable, not a missing name', async () => {
    const r = await runDiagnosis(cfg, deps({ lookup: vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'EAI_AGAIN' }) }) }))
    expect(r.steps[1]!.diagnoses[0]!.code).toBe('HOST_UNREACHABLE')
  })
  it('a DNS lookup that hangs times out', async () => {
    const r = await runDiagnosis(cfg, deps({ lookup: vi.fn(() => new Promise<void>(() => {})) }), { lookupTimeoutMs: 50 })
    expect(r.steps[1]!.diagnoses[0]!.code).toBe('HOST_UNREACHABLE')
    expect(r.steps[1]!.diagnoses[0]!.detail).toMatch(/timed out/)
  })
})
