import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { CaptureEventDto } from '@blocksuite2/contracts'

// Persists the captured feed to disk so it survives app restarts. The stream
// arrives in the main process; every event is appended here (bounded) and
// debounce-written to userData, and the renderer replays this history on mount
// via `capture:getHistory`. Cleared on logout so a different account starts fresh.
export interface CaptureStore {
  all(): CaptureEventDto[]
  append(e: CaptureEventDto): void
  clear(): void
  // Drop one player's events (single-player delete in the Players box).
  clearPlayer(playerUuid: string): void
  flush(): void
}

const FILE = 'capture-events.json'
const DEFAULT_CAP = 2000

export function createCaptureStore(opts: { dir: string; cap?: number }): CaptureStore {
  const cap = opts.cap ?? DEFAULT_CAP
  const path = join(opts.dir, FILE)
  let events: CaptureEventDto[] = []
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    if (Array.isArray(parsed)) events = parsed as CaptureEventDto[]
  } catch { /* no history yet / unreadable -> start empty */ }

  let timer: NodeJS.Timeout | null = null
  const writeNow = (): void => {
    try { mkdirSync(opts.dir, { recursive: true }); writeFileSync(path, JSON.stringify(events)) }
    catch { /* best effort */ }
  }
  const schedule = (): void => {
    if (timer) return
    timer = setTimeout(() => { timer = null; writeNow() }, 500)
  }

  return {
    all: () => events.slice(),
    append: (e) => {
      events.push(e)
      if (events.length > cap) events = events.slice(events.length - cap)
      schedule()
    },
    clear: () => {
      events = []
      if (timer) { clearTimeout(timer); timer = null }
      writeNow()
    },
    clearPlayer: (playerUuid) => {
      events = events.filter((e) => e.playerUuid !== playerUuid)
      if (timer) { clearTimeout(timer); timer = null }
      writeNow()
    },
    flush: () => {
      if (timer) { clearTimeout(timer); timer = null }
      writeNow()
    }
  }
}
