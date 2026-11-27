import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { PlayerFace } from '../../src/renderer/src/capture/PlayerFace'

describe('PlayerFace', () => {
  it('renders a fallback block (no img) when there is no skin', () => {
    const { container } = render(<PlayerFace skin={null} className="c" />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('span.c')).toBeTruthy()
  })
  it('shows the fallback while a valid skin loads (no crash)', () => {
    // jsdom does not fire Image.onload, so the cropped face never resolves; the
    // component must render the fallback without throwing.
    const value = btoa(JSON.stringify({ textures: { SKIN: { url: 'http://textures.minecraft.net/texture/abc' } } }))
    const { container } = render(<PlayerFace skin={value} className="c" />)
    expect(container.querySelector('span.c')).toBeTruthy()
  })
})
