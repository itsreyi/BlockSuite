// Links the renderer may open in the system browser. Anything else is denied,
// and no link ever opens a new Electron window (it would inherit the app's
// preload and privileges).
const ALLOWED_HOSTS = new Set(['block-suite.net', 'www.block-suite.net', 'discord.gg'])

export function externalUrlAllowed(raw: string): boolean {
  let url: URL
  try { url = new URL(raw) } catch { return false }
  return url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname)
}
