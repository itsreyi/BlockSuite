import { useEffect, useState, type JSX } from 'react'
import { Trash2, ListX } from 'lucide-react'
import type { CaptureFeed } from './useCaptureFeed'
import { PlayerCard } from './PlayerCard'
import { PlayerModal } from './PlayerModal'
import { LogsPanel } from './LogsPanel'
import type { GetClient } from './ClientTab'
import type { AckEvents } from './ModinjectActions'
import type { OnLive } from './LiveTab'
import type { CommandAction, CommandParams, ModinjectCommandResponse } from '@blocksuite2/contracts'
import { Card, CardHeader } from '../ui/Card'
import { IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Skeleton } from '../ui/Skeleton'

// Scroll area (fills the card height) with a hidden scrollbar (still scrolls).
const SCROLL = 'min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'

export function LivePlayers({ feed, watchedCommands, getClient, sendCommand, ackEvents, onLive }: {
  feed: CaptureFeed
  watchedCommands?: string[]
  getClient?: GetClient
  sendCommand?: (playerUuid: string, action: CommandAction, params: CommandParams) => Promise<ModinjectCommandResponse>
  ackEvents?: AckEvents
  onLive?: OnLive
}): JSX.Element {
  // The single bin toggles a delete mode: every card turns red and a click
  // removes that one player (instead of opening it). The double bin clears all.
  const [deleting, setDeleting] = useState(false)
  const deleteMode = deleting && feed.players.length > 0
  // A click anywhere outside the Players box leaves delete mode.
  useEffect(() => {
    if (!deleteMode) return
    const onDown = (e: MouseEvent): void => {
      const t = e.target as HTMLElement | null
      if (!t || !t.closest('[data-players-box]')) setDeleting(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [deleteMode])
  return (
    <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-4 md:grid-cols-3">
      <Card data-players-box className="flex h-full min-h-0 flex-col overflow-hidden bg-bg md:col-span-1">
        <CardHeader
          action={
            <div className="flex items-center gap-1">
              {feed.clearPlayer && (
                <IconButton
                  aria-label={deleteMode ? 'Done deleting players' : 'Delete players'}
                  aria-pressed={deleteMode}
                  disabled={feed.loading || feed.players.length === 0}
                  onClick={() => setDeleting((d) => !d)}
                  className={deleteMode ? 'border-error text-error' : undefined}
                >
                  <Icon icon={Trash2} size={16} />
                </IconButton>
              )}
              <IconButton
                aria-label="Clear all players"
                disabled={feed.loading || feed.players.length === 0}
                onClick={feed.clear}
              >
                <Icon icon={ListX} size={16} />
              </IconButton>
            </div>
          }
        >Players</CardHeader>

        <div className={SCROLL}>
          {feed.loading ? (
            // Placeholder cards while the persisted history replays.
            <div className="flex flex-col gap-3" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3 rounded-sm border border-border bg-surface-2 p-3">
                  <Skeleton className="h-10 w-10 shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                  <Skeleton className="h-5 w-14 shrink-0" />
                </div>
              ))}
            </div>
          ) : feed.players.length === 0 ? (
            <p className="text-sm text-muted">No player yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {feed.players.map((p) => (
                <PlayerCard
                  key={p.playerUuid}
                  player={p}
                  selected={feed.selected?.playerUuid === p.playerUuid}
                  onSelect={feed.select}
                  deleteMode={deleteMode}
                  onDelete={feed.clearPlayer}
                />
              ))}
            </div>
          )}
        </div>
      </Card>

      <LogsPanel feed={feed} watchedCommands={watchedCommands} />

      <PlayerModal player={feed.selected} onClose={() => feed.select(null)} watchedCommands={watchedCommands} getClient={getClient} sendCommand={sendCommand} ackEvents={ackEvents} onLive={onLive} />
    </div>
  )
}
