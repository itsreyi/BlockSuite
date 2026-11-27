import { useEffect, useState } from 'react'
import { skinUrlFromTextures } from './skin'

// Best skin PNG URL for a player: the event's own `skin` (Reverse Proxy base64
// textures, or a Mod Injector http(s) URL) when it yields one; otherwise a
// by-UUID lookup in the main process (Mojang session server). The lookup is only
// made when the event skin is unusable and a uuid is known, so Reverse Proxy
// players never hit it. Null while resolving / when nothing is available.
export function usePlayerSkinUrl(skin: string | null | undefined, uuid?: string | null): string | null {
  const direct = skinUrlFromTextures(skin)
  const [resolved, setResolved] = useState<string | null>(null)
  useEffect(() => {
    setResolved(null)
    if (direct || !uuid) return
    const fn = window.api?.capture?.resolveSkin
    if (!fn) return
    let cancelled = false
    void Promise.resolve(fn(uuid))
      .then((u) => { if (!cancelled) setResolved(typeof u === 'string' ? u : null) })
      .catch(() => { if (!cancelled) setResolved(null) })
    return () => { cancelled = true }
  }, [direct, uuid])
  return direct ?? resolved
}
