import { useEffect, useState } from 'react'
import { usePlayerSkinUrl } from './playerSkinUrl'

// Loads a player's full Minecraft skin PNG (the whole texture, not just the face
// crop PlayerFace draws) and returns it as a data URI suitable for a download link.
// Returns null while loading, when there is no skin URL, or on any failure (tainted
// canvas / no 2d context). Mirrors PlayerFace's crossOrigin load + guards.
export function useFullSkinDataUri(skin: string | null, uuid?: string | null): string | null {
  const [dataUri, setDataUri] = useState<string | null>(null)
  const url = usePlayerSkinUrl(skin, uuid)
  useEffect(() => {
    setDataUri(null)
    if (!url) return
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = (): void => {
      if (cancelled) return
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.width || 64
        canvas.height = img.height || 64
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(img, 0, 0)
        if (!cancelled) setDataUri(canvas.toDataURL('image/png'))
      } catch {
        /* tainted canvas / unsupported context -> keep null */
      }
    }
    img.src = url
    return () => { cancelled = true }
  }, [url])
  return dataUri
}
