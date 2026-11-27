import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { usePlayerSkinUrl } from '../../src/renderer/src/capture/playerSkinUrl'

const URL_ = 'https://textures.minecraft.net/texture/abc'
const UUID = '069a79f4-44e9-4726-a5be-fca90e38aaf5'
const resolveSkin = vi.fn()

beforeEach(() => {
  resolveSkin.mockReset()
  ;(globalThis as any).window.api = { capture: { resolveSkin } }
})

describe('usePlayerSkinUrl', () => {
  it('falls back to the by-uuid resolver when skin is null', async () => {
    resolveSkin.mockResolvedValue(URL_)
    const { result } = renderHook(() => usePlayerSkinUrl(null, UUID))
    await waitFor(() => expect(result.current).toBe(URL_))
    expect(resolveSkin).toHaveBeenCalledWith(UUID)
  })
  it('does not call the resolver for a Reverse Proxy base64 skin', () => {
    const b64 = btoa(JSON.stringify({ textures: { SKIN: { url: URL_ } } }))
    const { result } = renderHook(() => usePlayerSkinUrl(b64, UUID))
    expect(result.current).toBe(URL_)
    expect(resolveSkin).not.toHaveBeenCalled()
  })
  it('does not call the resolver for a ready http(s) skin url', () => {
    const { result } = renderHook(() => usePlayerSkinUrl(URL_, UUID))
    expect(result.current).toBe(URL_)
    expect(resolveSkin).not.toHaveBeenCalled()
  })
  it('stays null when no uuid, or when the resolver fails/returns null', async () => {
    const a = renderHook(() => usePlayerSkinUrl(null, null))
    expect(a.result.current).toBeNull()
    resolveSkin.mockRejectedValue(new Error('x'))
    const b = renderHook(() => usePlayerSkinUrl(null, UUID))
    await waitFor(() => expect(resolveSkin).toHaveBeenCalled())
    expect(b.result.current).toBeNull()
  })
})
