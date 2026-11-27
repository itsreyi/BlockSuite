import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import { usePlayerSkinUrl } from './playerSkinUrl'

// Renders a player's face cropped from their Minecraft skin. `skin` is the raw
// "textures" property value (base64 JSON); we decode it to the Mojang skin PNG
// url, load it, and crop the 8x8 face + hat overlay onto a canvas. Falls back to
// a blank block while loading, when there is no skin, or on any failure (a
// cracked player, a CORS-tainted canvas, an unsupported context).
export function PlayerFace({ skin, uuid, className }: { skin: string | null; uuid?: string | null; className?: string }): JSX.Element {
  const [face, setFace] = useState<string | null>(null)
  const url = usePlayerSkinUrl(skin, uuid)

  useEffect(() => {
    setFace(null)
    if (!url) return
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = (): void => {
      if (cancelled) return
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 64
        canvas.height = 64
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(img, 8, 8, 8, 8, 0, 0, 64, 64)   // base face
        ctx.drawImage(img, 40, 8, 8, 8, 0, 0, 64, 64)  // hat overlay
        if (!cancelled) setFace(canvas.toDataURL('image/png'))
      } catch {
        /* tainted canvas / unsupported context -> keep the fallback */
      }
    }
    img.src = url
    return () => { cancelled = true }
  }, [url])

  return face
    ? <img className={className} src={face} alt="" />
    : <span className={className} aria-hidden="true" />
}
