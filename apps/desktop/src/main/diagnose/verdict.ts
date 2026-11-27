import { diagnosis, type Diagnosis } from '../../shared/diagnostics'
import type { ForwardingMode } from '../../shared/reverseProxy'
import type { ProbeOutcome } from './loginProbe'
import { classifyKick, kickText } from './classifyKick'

// What the test login means for players coming through Block Suite with the
// current forwarding mode. [] = compatible.
export function loginVerdict(o: ProbeOutcome, forwarding: ForwardingMode): Diagnosis[] {
  switch (o.kind) {
    case 'online-mode': return [diagnosis('SERVER_ONLINE_MODE')]
    case 'plugin':
      if (o.channel === 'velocity:player_info') return forwarding === 'modern' ? [] : [diagnosis('NEEDS_MODERN_FORWARDING')]
      if (/^(fml|forge)/i.test(o.channel)) return [diagnosis('MODDED_SERVER')]
      return [diagnosis('LOGIN_CHECK_INCONCLUSIVE', { detail: `login plugin request on ${o.channel}` })]
    case 'accepted':
      if (forwarding === 'modern') return [diagnosis('FORWARDING_UNEXPECTED')]
      if (forwarding === 'legacy') return [diagnosis('FORWARDING_UNEXPECTED', { severity: 'warning' })]
      return []
    case 'inconclusive': return [diagnosis('LOGIN_CHECK_INCONCLUSIVE', { detail: o.detail })]
    case 'disconnect': {
      const text = kickText(o.reason)
      const code = classifyKick(text)
      if (code === 'NEEDS_LEGACY_FORWARDING' && forwarding === 'legacy') return []
      if (code === 'NOT_WHITELISTED' || code === 'BANNED') return [diagnosis(code, { severity: 'info', detail: text })]
      if (code === 'KICKED_OTHER') return [diagnosis(code, { severity: 'warning', detail: text })]
      // Recognised only by a keyword in free text: likely, not certain.
      if (code === 'ANTI_PROXY' || code === 'MODDED_SERVER') return [diagnosis(code, { severity: 'warning', detail: text })]
      return [diagnosis(code, { detail: text })]
    }
  }
}
