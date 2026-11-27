import type { JSX } from 'react'
import type { PlayerEntry, PlayerState } from './model'
import { PlayerFace } from './PlayerFace'
import { Badge } from '../ui/Badge'
import { cn } from '../ui/utils'

function stateLabel(s: PlayerState): string {
  switch (s.kind) {
    case 'menu':
      return 'In main menu'
    case 'singleplayer':
      return `In singleplayer world ${s.worldName ?? ''}`.trimEnd()
    case 'multiplayer':
      return `In server ${s.serverHost ?? ''}`.trimEnd()
  }
}

export function PlayerCard({ player, selected, onSelect, deleteMode, onDelete }: {
  player: PlayerEntry
  selected: boolean
  onSelect: (playerUuid: string) => void
  // Delete mode (toggled from the Players header): the card turns red and a
  // click removes that one player instead of opening it.
  deleteMode?: boolean
  onDelete?: (playerUuid: string) => void
}): JSX.Element {
  const total = player.log.length
  const focused = player.log.filter((e) => e.type === 'command' && e.focused).length
  const deletable = deleteMode === true && onDelete !== undefined
  return (
    <button
      type="button"
      aria-label={deletable ? `Delete ${player.username}` : undefined}
      onClick={() => (deletable ? onDelete(player.playerUuid) : onSelect(player.playerUuid))}
      className={cn(
        'relative flex w-full items-center gap-3 overflow-hidden rounded-sm border bg-surface-2 p-3 text-left transition',
        deletable ? 'border-error hover:bg-error/10' : 'border-border hover:border-secondary',
        !player.online && 'opacity-55'
      )}
    >
      <PlayerFace skin={player.skin} uuid={player.playerUuid}className="h-10 w-10 shrink-0 rounded-sm bg-surface object-cover" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-text">{player.username}</span>
        <span className="block truncate text-xs text-muted">
          {player.state ? stateLabel(player.state) : `${total} events | ${focused} watched`}
        </span>
      </span>
      <Badge variant={player.online ? 'online' : 'offline'}>{player.online ? 'Online' : 'Offline'}</Badge>
      {selected && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[linear-gradient(90deg,transparent,var(--primary),transparent)]"
        />
      )}
    </button>
  )
}
