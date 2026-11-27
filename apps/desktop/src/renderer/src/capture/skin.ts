// Extracts the skin PNG URL from a Minecraft "textures" game-profile property
// value — the base64-encoded JSON Mojang attaches to a premium player's
// profile. Returns null when the value is empty, not valid base64/JSON, or has
// no http(s) SKIN url (e.g. a cracked player with no textures).
export function skinUrlFromTextures(value: string | null | undefined): string | null {
  if (!value) return null
  // The Mod Injector sends the skin as a ready http(s) URL (Reverse Proxy sends the
  // base64 textures property); accept both.
  if (/^https?:\/\//.test(value)) return value
  try {
    const json = typeof atob === 'function'
      ? atob(value)
      : Buffer.from(value, 'base64').toString('utf8')
    const parsed = JSON.parse(json) as { textures?: { SKIN?: { url?: unknown } } }
    const url = parsed.textures?.SKIN?.url
    return typeof url === 'string' && /^https?:\/\//.test(url) ? url : null
  } catch {
    return null
  }
}
