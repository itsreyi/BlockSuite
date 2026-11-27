import type { CaptureEventDto } from '@blocksuite2/contracts'
import type { CaptureConfig } from '../../../shared/capture'

// The command name a selection matches against: the first token, lower-cased,
// with any leading slash stripped. '/ban Steve 7d' -> 'ban'.
export function commandName(command: string): string {
  return command.replace(/^\//, '').trim().split(/\s+/)[0]?.toLowerCase() ?? ''
}

// "Watched" is decided at render time: the per-event `focused` flag (set
// server-side, Reverse Proxy) OR membership in the owner's live watch list
// (Mod Injector, where `watchedCommands` is provided).
export function isWatchedCommand(e: CaptureEventDto, watchedCommands?: string[]): boolean {
  if (e.type !== 'command') return false
  if (e.focused === true) return true
  if (!watchedCommands || e.command == null) return false
  const name = commandName(e.command)
  return name !== '' && watchedCommands.some((c) => commandName(c) === name)
}

// The Mod Injector capture policy is a VIEW filter: the mod always captures
// everything (the server DB stays complete), and this decides what the app
// shows. It governs COMMAND events only — chat and connect/disconnect always
// pass (same rule as Reverse Proxy). `all` and `all_with_focus` keep every
// command (focus is a per-event flag, not a capture decision); `selected` keeps
// only commands whose name is in the owner's list.
export function passesViewPolicy(e: CaptureEventDto, cfg: CaptureConfig): boolean {
  if (e.type !== 'command') return true
  switch (cfg.captureCommands) {
    case 'all':
    case 'all_with_focus':
      return true
    case 'selected': {
      if (e.command == null) return false
      const name = commandName(e.command)
      return cfg.selectedCommands.some((c) => commandName(c) === name)
    }
    default:
      return true
  }
}

export function filterByViewPolicy(events: CaptureEventDto[], cfg: CaptureConfig): CaptureEventDto[] {
  return events.filter((e) => passesViewPolicy(e, cfg))
}
