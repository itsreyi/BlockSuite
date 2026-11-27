import type { CaptureEventDto } from '@blocksuite2/contracts'

export function parseSseChunk(buffer: string, chunk: string): { rest: string; events: string[] } {
  const text = buffer + chunk
  const parts = text.split('\n\n')
  const rest = parts.pop() ?? '' // last piece is incomplete (no trailing blank line yet)
  const events: string[] = []
  for (const block of parts) {
    for (const line of block.split('\n')) {
      if (line.startsWith('data:')) events.push(line.slice('data:'.length).trimStart())
      // comment lines (": ...") and other fields are ignored
    }
  }
  return { rest, events }
}

export type StreamOpener = (opts: {
  url: string
  token: string
  onChunk: (s: string) => void
  onStatus: (code: number) => void
  onClose: () => void
}) => () => void

const BACKOFF_STEPS_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]
const BACKOFF_JITTER = 0.2
// Hard cap on the SSE reassembly buffer: if the server never sends a blank-line
// frame terminator, `rest` would grow without bound. A single capture frame is a
// few hundred bytes; 1MB is far above any legitimate frame, so exceeding it means
// a broken stream — drop the buffer rather than grow forever.
const MAX_BUFFER_BYTES = 1_000_000

export function createCaptureStream(deps: {
  open: StreamOpener
  controlPlaneUrl: string
  getToken: () => string | null
  onEvent: (e: CaptureEventDto) => void
  onUnauthorized: () => void
  // SSE path on the control plane. Defaults to the Reverse Proxy owner stream;
  // the Mod Injector tab passes '/modinject/live' for the same machinery.
  path?: string
  setTimeoutFn?: typeof setTimeout
  clearTimeoutFn?: typeof clearTimeout
  random?: () => number
}) {
  const setTimeoutFn = deps.setTimeoutFn ?? setTimeout
  const clearTimeoutFn = deps.clearTimeoutFn ?? clearTimeout
  const random = deps.random ?? Math.random
  const url = deps.controlPlaneUrl.replace(/\/+$/, '') + (deps.path ?? '/ingest/stream')

  let wanted = false
  let cancel: (() => void) | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let backoffIndex = 0

  function scheduleReconnect(): void {
    if (!wanted) return
    const idx = Math.min(backoffIndex, BACKOFF_STEPS_MS.length - 1)
    const base = BACKOFF_STEPS_MS[idx]
    const delay = base * (1 + BACKOFF_JITTER * (random() * 2 - 1))
    backoffIndex = Math.min(backoffIndex + 1, BACKOFF_STEPS_MS.length - 1)
    reconnectTimer = setTimeoutFn(() => { reconnectTimer = null; connect() }, delay)
  }

  function connect(): void {
    if (!wanted) return
    const token = deps.getToken()
    if (!token) { scheduleReconnect(); return }
    let buffer = ''
    cancel = deps.open({
      url,
      token,
      onStatus: (code) => {
        if (code === 401) { wanted = false; if (cancel) { cancel(); cancel = null } deps.onUnauthorized(); return }
        if (code >= 200 && code < 300) { backoffIndex = 0 }
      },
      onChunk: (s) => {
        const r = parseSseChunk(buffer, s)
        buffer = r.rest
        // Guard against an unterminated frame growing the buffer without bound.
        if (buffer.length > MAX_BUFFER_BYTES) buffer = ''
        for (const raw of r.events) {
          try { deps.onEvent(JSON.parse(raw) as CaptureEventDto) } catch { /* skip a malformed frame */ }
        }
      },
      onClose: () => {
        cancel = null
        if (wanted) scheduleReconnect()
      }
    })
  }

  return {
    start(): void {
      if (wanted) return
      wanted = true
      backoffIndex = 0
      connect()
    },
    stop(): void {
      wanted = false
      if (reconnectTimer) { clearTimeoutFn(reconnectTimer); reconnectTimer = null }
      if (cancel) { cancel(); cancel = null }
    }
  }
}
