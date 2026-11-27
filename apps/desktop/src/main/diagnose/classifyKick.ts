import type { DiagnosisCode } from '../../shared/diagnostics'

// Flatten a disconnect reason (JSON chat component or plain text) to text.
// Translate keys are kept verbatim so vanilla's
// "multiplayer.disconnect.*" reasons stay classifiable.
export function kickText(raw: string): string {
  const flatten = (node: unknown): string => {
    if (typeof node === 'string') return node
    if (Array.isArray(node)) return node.map(flatten).join('')
    if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>
      let s = typeof o.text === 'string' ? o.text : typeof o.translate === 'string' ? o.translate : ''
      if (Array.isArray(o.extra)) s += o.extra.map(flatten).join('')
      return s
    }
    return ''
  }
  let text = raw
  const t = raw.trim()
  if (t.startsWith('{') || t.startsWith('[') || t.startsWith('"')) {
    try { text = flatten(JSON.parse(t)) } catch { /* not JSON: keep as is */ }
  }
  return text.replace(/§./g, '').trim()
}

// Order matters: specific forwarding/auth messages before generic words like
// "proxy" or "banned".
const RULES: [RegExp, DiagnosisCode][] = [
  [/requires you to connect with velocity/i, 'NEEDS_MODERN_FORWARDING'],
  [/unable to verify player details/i, 'MODERN_SECRET_MISMATCH'],
  [/enable it in your bungeecord config/i, 'NEEDS_LEGACY_FORWARDING'],
  [/unknown data in login hostname|did not send a forwarding request/i, 'FORWARDING_UNEXPECTED'],
  [/failed to verify username|unverified_username/i, 'SERVER_ONLINE_MODE'],
  [/not_whitelisted|not whitelisted|whitelist/i, 'NOT_WHITELISTED'],
  [/disconnect\.banned|\bbanned\b/i, 'BANNED'],
  [/server_full|server is full/i, 'SERVER_FULL'],
  [/outdated (client|server)|outdated_(client|server)|disconnect\.incompatible|incompatible client/i, 'VERSION_MISMATCH'],
  [/connection throttled/i, 'THROTTLED'],
  [/\bfml\b|forge|neoforge/i, 'MODDED_SERVER'],
  [/bungeeguard|tcpshield|onlyproxyjoin|\bvpn\b|\bproxy\b/i, 'ANTI_PROXY']
]

export function classifyKick(text: string): DiagnosisCode {
  for (const [re, code] of RULES) if (re.test(text)) return code
  return 'KICKED_OTHER'
}
