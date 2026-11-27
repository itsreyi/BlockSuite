import type { JSX, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { LiveFrameDto, LivePositionDto } from '@blocksuite2/contracts'
import type { SendCommand } from './ModinjectActions'
import { IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Modal } from '../ui/Modal'
import { useToast } from '../ui/toast'

// Mod Injector "Live" — on-demand telemetry from the player's own client.
// Each card starts a stream (`locate` / `watch`), re-sends the start every
// HEARTBEAT_MS (the mod auto-stops ~10s after the last start), and stops it on
// unmount / pause / offline. Only the LATEST position / frame is kept.
export type OnLive = (cb: (e: LivePositionDto | LiveFrameDto) => void) => () => void

const HEARTBEAT_MS = 5000

function useStream(action: 'locate' | 'watch', online: boolean, send: SendCommand, title: string, playerUuid: string): { running: boolean; toggle: () => void } {
  const { toast } = useToast()
  const [running, setRunning] = useState(true)
  const sendRef = useRef(send)
  sendRef.current = send
  const toastRef = useRef(toast)
  toastRef.current = toast

  useEffect(() => {
    if (!online || !running) return
    // Bind the send for THIS player now: the cleanup must stop this player's
    // stream even if the prop has since changed to another player's send.
    const boundSend = sendRef.current
    const params = { kind: action, enabled: true } as const
    let first = true
    const start = (): void => {
      const isFirst = first
      first = false
      void boundSend(action, params)
        .then((r) => {
          if (isFirst && r.delivered < 1) toastRef.current({ variant: 'error', title, body: 'Player offline. The mod is not connected.' })
        })
        .catch((err) => {
          if (isFirst) toastRef.current({ variant: 'error', title, body: err instanceof Error ? err.message : 'Failed to start.' })
        })
    }
    start()
    const id = setInterval(start, HEARTBEAT_MS)
    return () => {
      clearInterval(id)
      void boundSend(action, { kind: action, enabled: false }).catch(() => {})
    }
  }, [action, online, running, title, playerUuid])

  return { running, toggle: () => setRunning((r) => !r) }
}

export function LiveTab({ online, playerUuid, send, onLive }: {
  online: boolean
  playerUuid: string
  send: SendCommand
  onLive?: OnLive
}): JSX.Element {
  const [pos, setPos] = useState<LivePositionDto | null>(null)
  const [frame, setFrame] = useState<LiveFrameDto | null>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    setPos(null)
    setFrame(null)
    if (!onLive) return
    return onLive((e) => {
      if (e.playerUuid !== playerUuid) return
      if (e.kind === 'position') setPos(e)
      else if (e.kind === 'watch_frame') setFrame(e)
    })
  }, [onLive, playerUuid])

  // Drop the last position/frame the moment the player goes offline, so a frozen
  // snapshot never looks live.
  useEffect(() => {
    if (!online) { setPos(null); setFrame(null); setExpanded(false) }
  }, [online])

  const coords = useStream('locate', online, send, 'Coordinates', playerUuid)
  const watch = useStream('watch', online, send, 'Watch', playerUuid)

  return (
    <div className="flex flex-col gap-2">
      {!online && <span className="text-xs text-muted">Player offline. Live data is unavailable.</span>}

      <LiveCard title="Coordinates" desc="The player’s live position." running={coords.running} online={online} onToggle={coords.toggle}>
        {pos ? (
          <div className="flex flex-col gap-1 text-xs text-muted">
            <div className="flex gap-3 text-sm text-text">
              <span>X <span className="font-bold">{pos.x.toFixed(1)}</span></span>
              <span>Y <span className="font-bold">{pos.y.toFixed(1)}</span></span>
              <span>Z <span className="font-bold">{pos.z.toFixed(1)}</span></span>
            </div>
            <span>{pos.dimension}</span>
            {(pos.worldName ?? pos.serverHost) && <span>{pos.worldName ?? pos.serverHost}</span>}
          </div>
        ) : (
          <span className="text-xs text-muted">{online ? 'Waiting for the client…' : '—'}</span>
        )}
      </LiveCard>

      <LiveCard title="Watch" desc="The player’s screen, live." running={watch.running} online={online} onToggle={watch.toggle}>
        {frame ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label="Open the live screen in a larger 16:9 view"
            title="Open a larger 16:9 view"
            className="focus-ring block w-full cursor-pointer rounded-sm"
          >
            <img src={frame.dataUri} width={frame.width} height={frame.height} alt="Player screen" className="max-w-full rounded-sm" />
          </button>
        ) : (
          <span className="text-xs text-muted">{online ? 'Waiting for the client…' : '—'}</span>
        )}
      </LiveCard>

      <Modal open={expanded && !!frame} onClose={() => setExpanded(false)} title="Live screen" widthClass="max-w-4xl">
        <div className="aspect-video w-full overflow-hidden rounded bg-black">
          {frame && <img src={frame.dataUri} alt="Player screen" className="h-full w-full object-contain" />}
        </div>
      </Modal>
    </div>
  )
}

function LiveCard({ title, desc, running, online, onToggle, children }: {
  title: string
  desc: string
  running: boolean
  online: boolean
  onToggle: () => void
  children: ReactNode
}): JSX.Element {
  return (
    <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface-2 p-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-bold text-text">{title}</span>
          <span className="text-xs text-muted">{desc}</span>
        </div>
        <IconButton
          aria-label={`${running ? 'Pause' : 'Resume'} ${title}`}
          title={running ? 'Pause' : 'Resume'}
          disabled={!online}
          onClick={onToggle}
        >
          <Icon icon={running ? Pause : Play} size={16} />
        </IconButton>
      </div>
      {children}
    </div>
  )
}
