import { useEffect, useState } from 'react'
import { usePlayerSkinUrl } from './playerSkinUrl'

// Front-facing Minecraft character render (head + torso + arms + legs, with the
// overlay layers), composited from the player's skin into a data URI. Modern
// 64x64 skins get all four limbs + overlays; legacy 64x32 skins reuse the right
// arm/leg for both sides. Returns null while loading, without a skin, or on any
// failure (tainted canvas / no 2d context) — same guards as PlayerFace.
export function useSkinBody(skin: string | null, scale = 8, uuid?: string | null): string | null {
  const [uri, setUri] = useState<string | null>(null)
  const url = usePlayerSkinUrl(skin, uuid)
  useEffect(() => {
    setUri(null)
    if (!url) return
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = (): void => {
      if (cancelled) return
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 16 * scale
        canvas.height = 32 * scale
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.imageSmoothingEnabled = false
        const part = (sx: number, sy: number, sw: number, sh: number, dx: number, dy: number): void => {
          ctx.drawImage(img, sx, sy, sw, sh, dx * scale, dy * scale, sw * scale, sh * scale)
        }
        const modern = img.height >= 64
        // Head + hat.
        part(8, 8, 8, 8, 4, 0)
        part(40, 8, 8, 8, 4, 0)
        // Torso (+ jacket on modern).
        part(20, 20, 8, 12, 4, 8)
        if (modern) part(20, 36, 8, 12, 4, 8)
        // Arms.
        part(44, 20, 4, 12, 0, 8)  // right arm -> left of view
        part(44, 20, 4, 12, 12, 8) // legacy: reuse right arm for the other side
        if (modern) {
          part(36, 52, 4, 12, 12, 8) // left arm
          part(44, 36, 4, 12, 0, 8)  // right sleeve
          part(52, 52, 4, 12, 12, 8) // left sleeve
        }
        // Legs.
        part(4, 20, 4, 12, 4, 20)  // right leg
        part(4, 20, 4, 12, 8, 20)  // legacy: reuse right leg for the other side
        if (modern) {
          part(20, 52, 4, 12, 8, 20) // left leg
          part(4, 36, 4, 12, 4, 20)  // right pant
          part(4, 52, 4, 12, 8, 20)  // left pant
        }
        if (!cancelled) setUri(canvas.toDataURL('image/png'))
      } catch {
        /* tainted canvas / unsupported context -> keep null */
      }
    }
    img.src = url
    return () => { cancelled = true }
  }, [url, scale])
  return uri
}
