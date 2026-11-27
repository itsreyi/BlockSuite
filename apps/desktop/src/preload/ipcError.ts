// `ipcMain.handle` serializes ANY thrown error to the renderer as a string of
// the form `Error invoking remote method '<channel>': <Name>: <message>`,
// regardless of what class was actually thrown on the main side (see
// Electron's ipcMain.handle docs). Main already reduces every handler error to
// a plain `Error` carrying just the user-facing message (see
// `src/main/ipc/index.ts`'s `guardApiErrors`), but that alone cannot stop
// Electron from re-wrapping it on the way across the bridge. This runs on the
// renderer side of that wrapping, so it is the last point that can strip it
// before UI code ever sees the message.
const IPC_ERROR_PREFIX = /^Error invoking remote method '[^']*':\s*(?:[A-Za-z_$][\w$.]*:\s*)?/

/**
 * Strips Electron's `ipcMain.handle` error-wrapping prefix (and the
 * re-serialized error's own `Name: ` prefix) from a rejected `invoke()`
 * error, returning a plain `Error` with just the original message. A message
 * with no such prefix passes through unchanged. A non-`Error` rejection is
 * coerced to a string message.
 */
export function unwrapIpcError(err: unknown): Error {
  if (!(err instanceof Error)) return new Error(String(err))
  return new Error(err.message.replace(IPC_ERROR_PREFIX, ''))
}
