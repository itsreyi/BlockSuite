import type { JSX } from 'react'
import { useState } from 'react'
import { Copy, Trash2 } from 'lucide-react'
import type { CaptureEventDto } from '@blocksuite2/contracts'
import type { AppLogEntry } from '../../../shared/appLog'
import type { CaptureFeed } from './useCaptureFeed'
import { useAppLogs } from './useAppLogs'
import { isWatchedCommand } from './viewPolicy'
import { Card, CardHeader } from '../ui/Card'
import { NavTab, onTabListKeyDown } from '../ui/NavTab'
import { IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { cn } from '../ui/utils'

// Fills the card height with a hidden scrollbar (still scrolls), matching Players.
const SCROLL = 'min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'

type LogsTab = 'events' | 'app'
const TABS: { key: LogsTab; label: string }[] = [
  { key: 'events', label: 'Events' },
  { key: 'app', label: 'App' }
]

function fmtTime(iso: string): string {
  const t = Date.parse(iso)
  return Number.isNaN(t) ? iso : new Date(t).toLocaleTimeString()
}

// One human-readable line per capture event, so a user can follow who did what.
export function describeEvent(e: CaptureEventDto, watchedCommands?: string[]): { label: string; detail: string } {
  const modInjector = e.module === 'mod-injector'
  switch (e.type) {
    case 'player_connect':
      return { label: 'connect', detail: `${e.username} ${modInjector ? 'client open' : 'joined'}` }
    case 'player_disconnect':
      return { label: 'disconnect', detail: `${e.username} ${modInjector ? 'client closed' : 'left'}` }
    case 'state':
      if (modInjector) {
        if (e.locationKind === 'singleplayer') return { label: 'state', detail: `${e.username} entered singleplayer world ${e.worldName ?? ''}`.trimEnd() }
        if (e.locationKind === 'multiplayer') return { label: 'state', detail: `${e.username} entered server ${e.serverHost ?? ''}`.trimEnd() }
        if (e.locationKind === 'menu') return { label: 'state', detail: `${e.username} returned to main menu` }
      }
      return { label: 'event', detail: e.username }
    case 'chat':
      return { label: 'chat', detail: `${e.username}: ${e.message ?? ''}` }
    case 'command': {
      // Always show commands with a leading slash (some sources send it bare).
      const cmd = e.command ? (e.command.startsWith('/') ? e.command : `/${e.command}`) : ''
      return {
        label: isWatchedCommand(e, watchedCommands) ? 'watched' : 'command',
        detail: `${e.username}: ${cmd}`
      }
    }
    default:
      return { label: 'event', detail: e.username }
  }
}

const EVENT_LABEL_COLOR: Record<string, string> = {
  connect: 'text-emerald-400',
  disconnect: 'text-muted',
  state: 'text-emerald-400',
  chat: 'text-sky-400',
  command: 'text-amber-400',
  watched: 'text-primary'
}

function EventLogs({ events, watchedCommands }: { events: CaptureEventDto[]; watchedCommands?: string[] }): JSX.Element {
  if (events.length === 0) {
    return <p className="text-sm text-muted">No events yet.</p>
  }
  // Oldest first, newest at the bottom (terminal-style).
  return (
    <ul className="flex list-none flex-col gap-1 pl-0 font-mono text-xs">
      {events.map((e, i) => {
        const { label, detail } = describeEvent(e, watchedCommands)
        return (
          <li key={`${e.occurredAt}-${i}`} className="flex items-start gap-2">
            <span className="shrink-0 text-muted">{fmtTime(e.occurredAt)}</span>
            <span className={cn('shrink-0 uppercase', EVENT_LABEL_COLOR[label] ?? 'text-muted')}>{label}</span>
            <span className="min-w-0 break-words text-text">{detail}</span>
          </li>
        )
      })}
    </ul>
  )
}

const LEVEL_COLOR: Record<AppLogEntry['level'], string> = {
  info: 'text-muted',
  warn: 'text-amber-400',
  error: 'text-red-400'
}

function AppLogs({ entries }: { entries: AppLogEntry[] }): JSX.Element {
  if (entries.length === 0) {
    return <p className="text-sm text-muted">No app logs yet.</p>
  }
  return (
    <ul className="flex list-none flex-col gap-1 pl-0 font-mono text-xs">
      {entries.map((e, i) => (
        <li key={`${e.time}-${i}`} className="flex items-start gap-2">
          <span className="shrink-0 text-muted">{fmtTime(e.time)}</span>
          <span className={cn('shrink-0 uppercase', LEVEL_COLOR[e.level])}>{e.level}</span>
          <span className="min-w-0 whitespace-pre-wrap break-words text-text">{e.message}</span>
        </li>
      ))}
    </ul>
  )
}

// Plain-text dump of the current tab, for the copy button.
function eventLine(e: CaptureEventDto, watchedCommands?: string[]): string {
  const { label, detail } = describeEvent(e, watchedCommands)
  return `${fmtTime(e.occurredAt)} ${label.toUpperCase()} ${detail}`
}
function appLine(e: AppLogEntry): string {
  return `${fmtTime(e.time)} ${e.level.toUpperCase()} ${e.message}`
}

export function LogsPanel({ feed, watchedCommands }: { feed: CaptureFeed; watchedCommands?: string[] }): JSX.Element {
  const [tab, setTab] = useState<LogsTab>('events')
  const appLogs = useAppLogs()

  const isEvents = tab === 'events'
  const empty = isEvents ? feed.events.length === 0 : appLogs.entries.length === 0
  const copy = async (): Promise<void> => {
    const text = isEvents
      ? feed.events.map((e) => eventLine(e, watchedCommands)).join('\n')
      : appLogs.entries.map(appLine).join('\n')
    try { await navigator.clipboard.writeText(text) } catch { /* noop */ }
  }
  // Events live in the shared capture feed, so clearing them clears the roster too
  // (same as the Players trash); App logs clear the view only.
  const clear = isEvents ? feed.clear : appLogs.clear

  return (
    <Card className="flex h-full min-h-0 flex-col overflow-hidden bg-bg md:col-span-2">
      <CardHeader
        action={
          <div className="flex items-center gap-2">
            <div role="tablist" aria-label="Logs" className="flex gap-1" onKeyDown={onTabListKeyDown}>
              {TABS.map((t) => (
                <NavTab
                  key={t.key}
                  id={`logs-tab-${t.key}`}
                  controls="logs-tabpanel"
                  label={t.label}
                  active={tab === t.key}
                  onClick={() => setTab(t.key)}
                />
              ))}
            </div>
            <IconButton aria-label="Copy logs" disabled={empty} onClick={copy}>
              <Icon icon={Copy} size={16} />
            </IconButton>
            <IconButton aria-label="Clear logs" disabled={empty} onClick={clear}>
              <Icon icon={Trash2} size={16} />
            </IconButton>
          </div>
        }
      >Logs</CardHeader>

      <div id="logs-tabpanel" role="tabpanel" aria-labelledby={`logs-tab-${tab}`} tabIndex={0} className={SCROLL}>
        {isEvents
          ? <EventLogs events={feed.events} watchedCommands={watchedCommands} />
          : <AppLogs entries={appLogs.entries} />}
      </div>
    </Card>
  )
}
