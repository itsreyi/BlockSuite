export function parseCommandLines(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const line of text.split('\n')) {
    const t = line.trim()
    if (t === '' || seen.has(t)) continue
    seen.add(t)
    out.push(t)
  }
  return out
}

export function formatCommandLines(list: string[]): string {
  return list.join('\n')
}

// Mod Injector contract (MI-5): the mod captures commands WITH their leading '/',
// so every stored selectedCommands entry must carry it too. Prepends it when the
// owner omitted it; drops a bare '/' and dupes created by the normalisation.
export function withLeadingSlash(list: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    const raw = item.trim()
    if (raw === '' || raw === '/') continue
    const t = raw.startsWith('/') ? raw : `/${raw}`
    if (seen.has(t)) continue
    seen.add(t)
    out.push(t)
  }
  return out
}
