import { describe, it, expect, vi } from 'vitest'
import { chooseIconDataUri } from '../../src/main/services/iconPicker'

describe('chooseIconDataUri', () => {
  it('returns a data URI for a picked PNG', async () => {
    const res = await chooseIconDataUri({
      showOpen: vi.fn(async () => ({ canceled: false, filePaths: ['/x/icon.png'] })) as never,
      read: () => Buffer.from('PNG'),
      toPng64: (b) => b // passthrough (real path resizes via nativeImage)
    })
    expect(res).toBe(`data:image/png;base64,${Buffer.from('PNG').toString('base64')}`)
  })
  it('applies the 64x64 resize before encoding', async () => {
    const toPng64 = vi.fn(() => Buffer.from('SMALL'))
    const res = await chooseIconDataUri({
      showOpen: vi.fn(async () => ({ canceled: false, filePaths: ['/x/big.png'] })) as never,
      read: () => Buffer.from('HUGE-1024x1024'),
      toPng64
    })
    expect(toPng64).toHaveBeenCalledWith(Buffer.from('HUGE-1024x1024'))
    expect(res).toBe(`data:image/png;base64,${Buffer.from('SMALL').toString('base64')}`)
  })
  it('returns null when cancelled', async () => {
    const res = await chooseIconDataUri({
      showOpen: vi.fn(async () => ({ canceled: true, filePaths: [] })) as never,
      read: () => Buffer.from('x')
    })
    expect(res).toBeNull()
  })
  it('returns null when the read throws', async () => {
    const res = await chooseIconDataUri({
      showOpen: vi.fn(async () => ({ canceled: false, filePaths: ['/x/icon.png'] })) as never,
      read: () => { throw new Error('read fail') }
    })
    expect(res).toBeNull()
  })
  it('returns null when the dialog itself throws', async () => {
    const res = await chooseIconDataUri({
      showOpen: vi.fn(async () => { throw new Error('dialog fail') }) as never,
      read: () => Buffer.from('x')
    })
    expect(res).toBeNull()
  })
})
