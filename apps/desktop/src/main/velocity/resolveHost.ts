import { isIP } from 'node:net'
import { lookup } from 'node:dns/promises'

// Velocity validates each registered server address with Guava's hostname rules,
// which reject perfectly-resolvable hostnames that contain an underscore (common
// for free hosts, e.g. aternos `easy_parkour.aternos.me`). Velocity then refuses
// to load velocity.toml and exits code 1. To accept such destinations we resolve
// the host to an IP ourselves and write that into the config; a Minecraft backend
// is a raw TCP endpoint, so connecting by IP:port is equivalent.
//
// Only "unsafe" hosts are touched: an IP literal or a strictly-valid hostname is
// passed through unchanged, so normal destinations behave exactly as before. If
// resolution fails, the original host is returned (Velocity then fails as it
// would have anyway, surfacing the real error).

// A hostname Velocity accepts: dot-separated labels of [A-Za-z0-9-], no label
// starting/ending with a hyphen. Notably excludes underscores.
const SAFE_HOSTNAME = /^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/

export async function resolveDestinationHost(
  host: string,
  deps: { lookupFn?: (h: string) => Promise<{ address: string }> } = {}
): Promise<string> {
  if (isIP(host) !== 0) return host // already an IP literal
  if (SAFE_HOSTNAME.test(host)) return host // Velocity accepts it as-is
  const lookupFn = deps.lookupFn ?? ((h: string) => lookup(h))
  try {
    const { address } = await lookupFn(host)
    return address || host
  } catch {
    return host
  }
}
