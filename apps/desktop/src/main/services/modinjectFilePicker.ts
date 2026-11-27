import { dialog } from 'electron'

type ShowOpen = typeof dialog.showOpenDialog
type ShowSave = typeof dialog.showSaveDialog

// Opens a file picker for the carrier Fabric mod (.jar) to inject into. Returns
// the chosen path or null when cancelled. Dialog is injectable for tests.
export async function chooseCarrierJar(deps: { showOpen?: ShowOpen } = {}): Promise<string | null> {
  const showOpen = deps.showOpen ?? dialog.showOpenDialog
  try {
    const res = await showOpen({ properties: ['openFile'], filters: [{ name: 'Fabric mod', extensions: ['jar'] }] })
    if (res.canceled || res.filePaths.length === 0) return null
    return res.filePaths[0]
  } catch {
    return null
  }
}

// Opens a save dialog for the injected jar's output path. Returns the chosen
// path or null when cancelled. `suggestedName` seeds the default file name.
export async function chooseOutputJar(
  deps: { showSave?: ShowSave; suggestedName?: string } = {}
): Promise<string | null> {
  const showSave = deps.showSave ?? dialog.showSaveDialog
  try {
    const res = await showSave({
      defaultPath: deps.suggestedName ?? 'injected.jar',
      filters: [{ name: 'Fabric mod', extensions: ['jar'] }]
    })
    if (res.canceled || !res.filePath) return null
    return res.filePath
  } catch {
    return null
  }
}
