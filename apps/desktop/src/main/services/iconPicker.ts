import { dialog, nativeImage } from 'electron'
import { readFileSync } from 'fs'

type ShowOpen = typeof dialog.showOpenDialog

// Velocity requires server-icon.png to be exactly 64x64; a larger image is
// rejected ("Image is not 64x64") and no icon is shown. Normalize any picked
// PNG down to 64x64 before returning it.
function resizeTo64(buf: Buffer): Buffer {
  return nativeImage.createFromBuffer(buf).resize({ width: 64, height: 64 }).toPNG()
}

// Opens a PNG file picker and returns a 64x64 data:image/png;base64 URI, or null
// when cancelled or unreadable. dialog/read/toPng64 are injectable for tests.
export async function chooseIconDataUri(
  deps: { showOpen?: ShowOpen; read?: (path: string) => Buffer; toPng64?: (buf: Buffer) => Buffer } = {}
): Promise<string | null> {
  const showOpen = deps.showOpen ?? dialog.showOpenDialog
  const read = deps.read ?? ((p: string) => readFileSync(p))
  const toPng64 = deps.toPng64 ?? resizeTo64
  try {
    const res = await showOpen({ properties: ['openFile'], filters: [{ name: 'PNG image', extensions: ['png'] }] })
    if (res.canceled || res.filePaths.length === 0) return null
    const png = toPng64(read(res.filePaths[0]))
    return `data:image/png;base64,${png.toString('base64')}`
  } catch {
    // A throwing dialog (rare) or an unreadable/invalid PNG both yield "no icon".
    return null
  }
}
