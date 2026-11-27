import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useFullSkinDataUri } from '../../src/renderer/src/capture/fullSkin'

describe('useFullSkinDataUri', () => {
  it('returns null for a null skin', () => {
    const { result } = renderHook(() => useFullSkinDataUri(null))
    expect(result.current).toBeNull()
  })
  it('returns null for a value with no valid SKIN url (jsdom never loads the image)', () => {
    const { result } = renderHook(() => useFullSkinDataUri('not-base64-textures'))
    expect(result.current).toBeNull()
  })
})
