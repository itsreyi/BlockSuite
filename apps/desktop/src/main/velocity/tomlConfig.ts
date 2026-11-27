import type { ReverseProxyConfig } from '../../shared/reverseProxy'
import { forwardingNeedsSecret } from '../../shared/reverseProxy'

// Escapes a string for a TOML basic (double-quoted) string: backslashes and
// double-quotes are escaped, CR/LF collapsed to a space (a MOTD is one logical
// line; a raw newline would break the basic string), and any other C0 control
// character stripped — those are invalid raw in a TOML basic string.
export function tomlBasicString(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
}

// Renders velocity.toml: one internal bind, one registered destination server,
// the chosen forwarding mode, and the SP6b customizations (online-mode, MOTD,
// show-max-players). Unset customizations keep Velocity's defaults.
export function renderVelocityConfig(
  cfg: ReverseProxyConfig,
  opts: { bindPort: number }
): { toml: string; secret: string | null } {
  if (forwardingNeedsSecret(cfg.forwardingMode) && !cfg.forwardingSecret) {
    throw new Error(`forwarding secret required for mode ${cfg.forwardingMode}`)
  }
  const destination = `${cfg.destinationHost}:${cfg.destinationPort}`
  const lines = [
    'config-version = "2.7"',
    `bind = "127.0.0.1:${opts.bindPort}"`,
    `online-mode = ${cfg.onlineMode ?? true}`,
    `player-info-forwarding-mode = "${cfg.forwardingMode}"`,
    'forwarding-secret-file = "forwarding.secret"'
  ]
  if (typeof cfg.motd === 'string' && cfg.motd.trim() !== '') {
    lines.push(`motd = "${tomlBasicString(cfg.motd)}"`)
  }
  if (typeof cfg.maxPlayers === 'number' && Number.isInteger(cfg.maxPlayers) && cfg.maxPlayers >= 1) {
    lines.push(`show-max-players = ${cfg.maxPlayers}`)
  }
  lines.push('', '[servers]', `destination = "${destination}"`, 'try = ["destination"]', '')
  // An explicit empty [forced-hosts] overrides Velocity's built-in default
  // (lobby.example.com → lobby, etc.), whose phantom server names would
  // otherwise fail config validation and abort startup with exit code 1.
  lines.push('[forced-hosts]', '')
  // Velocity accepts every player through the desktop tunnel, which arrives on
  // loopback; the relay prepends a PROXY protocol v1 header carrying the real
  // client address, so haproxy-protocol lets Velocity (and the capture plugin's
  // getRemoteAddress) see the true IP instead of 127.0.0.1.
  lines.push('[advanced]', 'haproxy-protocol = true', '')
  const toml = lines.join('\n')
  const secret = forwardingNeedsSecret(cfg.forwardingMode) ? cfg.forwardingSecret : null
  return { toml, secret }
}
