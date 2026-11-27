import { CATALOGUE, type Diagnosis } from '../../shared/diagnostics'
import type { ReverseProxyConfig } from '../../shared/reverseProxy'

const IPV4 = /\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g
// IPv6: the full 8-group form, or any form with "::". Requiring one of the two
// keeps log timestamps like 12:00:01 out.
const H = '[0-9a-fA-F]{1,4}'
const IPV6 = new RegExp(`\\[?(?:(?:${H}:){7}${H}|(?:${H}(?::${H})*)?::(?:${H}(?::${H})*)?)(?:%[0-9A-Za-z]+)?\\]?`, 'g')
const redactLine = (l: string): string => l
  .replace(IPV6, (m) => (/[0-9a-fA-F]/.test(m) ? '<ip>' : m))
  .replace(/Bearer\s+\S+/gi, 'Bearer <redacted>')
  .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '<token>')
  .replace(IPV4, (ip) => (ip === '127.0.0.1' ? ip : '<ip>'))

export function buildReport(input: {
  appVersion: string; platform: string; arch: string; osRelease: string
  config: ReverseProxyConfig | null; diagnosis: Diagnosis | null; appLog: string[]; velocityLog: string[]
  components?: Record<string, string>
}): string {
  const c = input.config
  const cfg = c ? [
    `destination: ${c.destinationHost}:${c.destinationPort}`,
    `forwarding: ${c.forwardingMode}${c.forwardingSecret ? ' (secret set)' : ''}`,
    `online mode: ${c.onlineMode ?? true}`,
    `compatibility (Via): ${c.viaEnabled ? 'on' : 'off'}`,
    `whitelist: ${c.whitelistEnabled ? 'on' : 'off'} (${c.whitelist?.length ?? 0} names)`
  ] : ['(no configuration saved)']
  const d = input.diagnosis
  const diag = d ? [`${d.code} (${d.category}/${d.severity}) ${CATALOGUE[d.code].title}`, ...(d.player ? [`player: ${d.player}`] : []), ...(d.detail ? [`detail: ${redactLine(d.detail)}`] : []), `at: ${d.at}`] : ['(none)']
  return [
    `Block Suite ${input.appVersion} on ${input.platform} ${input.arch} (${input.osRelease})`,
    ...Object.entries(input.components ?? {}).map(([k, v]) => `${k} ${v}`),
    '', '## Diagnosis', ...diag,
    '', '## Configuration', ...cfg,
    '', '## App log (last 200)', ...input.appLog.slice(-200).map(redactLine),
    '', '## Velocity log (last 200)', ...input.velocityLog.slice(-200).map(redactLine)
  ].join('\n')
}
