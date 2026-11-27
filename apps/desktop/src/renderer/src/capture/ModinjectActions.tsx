import type { JSX, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Send, SquarePen } from 'lucide-react'
import type { CommandAction, CommandParams, ModinjectCommandResponse } from '@blocksuite2/contracts'
import type { ModinjectActionMessages } from '../../../shared/modinjectSettings'
import { EMPTY_MODINJECT_MESSAGES } from '../../../shared/modinjectSettings'
import { Modal } from '../ui/Modal'
import { Button, IconButton } from '../ui/Button'
import { Input } from '../ui/Input'
import { Icon } from '../ui/Icon'
import { useToast } from '../ui/toast'
import { cn } from '../ui/utils'

// Mod Injector "Actions" — Display (title/actionbar/chat shown on the client),
// Run (a chat message or a command AS the client), Kick, Connect, and client
// restrictions. Every effect is scoped to the player's own client. Each message
// action offers two buttons: send the PRESET text (configured in Customize →
// Look → Messages) or compose one on the spot. When the player is offline every
// button is disabled; progress/outcome is surfaced as toasts, not inline text.
export type SendCommand = (action: CommandAction, params: CommandParams) => Promise<ModinjectCommandResponse>
// Subscribe to live mod-injector events; the Actions panel reads only the
// command_ack signals (other events are ignored here — they are the capture feed's).
export type AckEvents = (cb: (e: { kind?: string; commandId?: string; status?: string; detail?: string }) => void) => () => void

type Result = { state: 'offline' | 'sent' | 'no_reply' | 'ok' | 'failed' | 'not_applicable'; detail?: string }

type Panel =
  | 'displayTitle' | 'displayActionbar' | 'displayChat'
  | 'runChat' | 'runCommand' | 'kick' | 'connect'
  | 'disable_chat' | 'anti_close'

const ACK_TIMEOUT_MS = 6000

function resultLine(r: Result): { text: string; tone: 'muted' | 'ok' | 'error' } {
  switch (r.state) {
    case 'offline': return { text: 'Player offline. The mod is not connected.', tone: 'error' }
    case 'sent': return { text: 'Delivered, waiting for the client…', tone: 'muted' }
    case 'no_reply': return { text: 'Delivered (no reply from the client).', tone: 'muted' }
    case 'ok': return { text: 'Done.', tone: 'ok' }
    case 'not_applicable': return { text: r.detail ? `Not applicable: ${r.detail}` : 'Not applicable (player not in a world/server).', tone: 'error' }
    case 'failed': return { text: r.detail ? `Failed: ${r.detail}` : 'Failed.', tone: 'error' }
  }
}

// The compose dialog's input shape (a superset of what any one action needs).
interface ComposeVals { title: string; subtitle: string; text: string }
type Form = 'title' | 'text' | 'command' | 'kick' | 'connect'

interface ActionRow {
  panel: Exclude<Panel, 'disable_chat' | 'anti_close'>
  action: CommandAction
  group: 'Display' | 'Run' | 'Server'
  title: string
  desc: string
  form: Form
  hasPreset: boolean
  build: (v: ComposeVals) => CommandParams
  presetVals: (m: ModinjectActionMessages) => ComposeVals
  presetReady: (m: ModinjectActionMessages) => boolean
}

const empty: ComposeVals = { title: '', subtitle: '', text: '' }

const ROWS: ActionRow[] = [
  {
    panel: 'displayTitle', action: 'display', group: 'Display', title: 'Title', desc: 'Show a big title + subtitle on the player’s screen.',
    form: 'title', hasPreset: true,
    build: (v) => ({ kind: 'title', title: v.title, subtitle: v.subtitle || undefined }),
    presetVals: (m) => ({ title: m.displayTitle, subtitle: m.displaySubtitle, text: '' }),
    presetReady: (m) => m.displayTitle.trim() !== ''
  },
  {
    panel: 'displayActionbar', action: 'display', group: 'Display', title: 'Action bar', desc: 'Show a line above the player’s hotbar.',
    form: 'text', hasPreset: true,
    build: (v) => ({ kind: 'actionbar', text: v.text }),
    presetVals: (m) => ({ ...empty, text: m.displayActionbar }),
    presetReady: (m) => m.displayActionbar.trim() !== ''
  },
  {
    panel: 'displayChat', action: 'display', group: 'Display', title: 'Chat', desc: 'Print a line in the player’s chat (client-side only).',
    form: 'text', hasPreset: true,
    build: (v) => ({ kind: 'chat', text: v.text }),
    presetVals: (m) => ({ ...empty, text: m.displayChat }),
    presetReady: (m) => m.displayChat.trim() !== ''
  },
  {
    panel: 'runChat', action: 'run', group: 'Run', title: 'Run chat', desc: 'Send a chat message as the player (needs a world/server).',
    form: 'text', hasPreset: true,
    build: (v) => ({ kind: 'chat', text: v.text }),
    presetVals: (m) => ({ ...empty, text: m.runChat }),
    presetReady: (m) => m.runChat.trim() !== ''
  },
  {
    panel: 'runCommand', action: 'run', group: 'Run', title: 'Run command', desc: 'Run a slash command as the player (needs a world/server).',
    form: 'command', hasPreset: true,
    build: (v) => ({ kind: 'command', text: v.text }),
    presetVals: (m) => ({ ...empty, text: m.runCommand }),
    presetReady: (m) => m.runCommand.trim() !== ''
  },
  {
    panel: 'kick', action: 'kick', group: 'Server', title: 'Kick', desc: 'Disconnect the player from their current server.',
    form: 'kick', hasPreset: true,
    build: (v) => ({ kind: 'kick', reason: v.text.trim() || undefined }),
    presetVals: (m) => ({ ...empty, text: m.kick }),
    presetReady: () => true
  },
  {
    panel: 'connect', action: 'connect', group: 'Server', title: 'Connect', desc: 'Make the player’s client connect to another server.',
    form: 'connect', hasPreset: false,
    build: (v) => ({ kind: 'connect', address: v.text.trim() }),
    presetVals: () => ({ ...empty }),
    presetReady: () => false
  }
]

export function ModinjectActions({ online, send, ackEvents, messages: messagesProp }: {
  online: boolean
  send: SendCommand
  ackEvents?: AckEvents
  // Preset messages. When omitted, loaded from the saved Mod Injector settings.
  messages?: ModinjectActionMessages
}): JSX.Element {
  const { toast } = useToast()
  const [loaded, setLoaded] = useState<ModinjectActionMessages | null>(messagesProp ?? null)
  useEffect(() => {
    if (messagesProp) { setLoaded(messagesProp); return }
    let ignore = false
    const p = window.api?.modinject?.getSettings?.()
    if (!p) return
    void p.then((s) => { if (!ignore) setLoaded(s?.messages ?? EMPTY_MODINJECT_MESSAGES) })
      .catch(() => { if (!ignore) setLoaded(EMPTY_MODINJECT_MESSAGES) })
    return () => { ignore = true }
  }, [messagesProp])
  const messages = loaded ?? EMPTY_MODINJECT_MESSAGES

  // UI reflects the LAST-SENT intended state; there is no server-side lock readback.
  const [lock, setLock] = useState<{ disable_chat: boolean | null; anti_close: boolean | null }>({ disable_chat: null, anti_close: null })
  // Panels with an in-flight command (buttons disabled until it resolves).
  const [busy, setBusy] = useState<Partial<Record<Panel, boolean>>>({})
  const [compose, setCompose] = useState<ActionRow | null>(null)
  // Pending commandId -> { panel, title }, so an incoming ack toasts + unbusies it.
  const pending = useRef<Map<string, { panel: Panel; title: string }>>(new Map())

  const notify = (title: string, r: Result): void => {
    const { text, tone } = resultLine(r)
    const variant = tone === 'ok' ? 'success' : tone === 'error' ? 'error' : 'info'
    toast({ variant, title, body: text })
  }

  useEffect(() => {
    if (!ackEvents) return
    const unsub = ackEvents((e) => {
      if (e.kind !== 'command_ack' || typeof e.commandId !== 'string') return
      const hit = pending.current.get(e.commandId)
      if (!hit) return
      pending.current.delete(e.commandId)
      const status = e.status === 'ok' || e.status === 'not_applicable' || e.status === 'failed' ? e.status : 'failed'
      setBusy((b) => ({ ...b, [hit.panel]: false }))
      notify(hit.title, { state: status, detail: e.detail })
    })
    return unsub
    // notify closes over `toast`, which is stable from the provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ackEvents])

  const dispatch = async (panel: Panel, title: string, action: CommandAction, params: CommandParams): Promise<void> => {
    setBusy((b) => ({ ...b, [panel]: true }))
    try {
      const res = await send(action, params)
      if (res.delivered < 1) { notify(title, { state: 'offline' }); setBusy((b) => ({ ...b, [panel]: false })); return }
      notify(title, { state: 'sent' })
      pending.current.set(res.commandId, { panel, title })
      const id = res.commandId
      setTimeout(() => {
        if (!pending.current.has(id)) return
        pending.current.delete(id)
        setBusy((b) => ({ ...b, [panel]: false }))
        notify(title, { state: 'no_reply' })
      }, ACK_TIMEOUT_MS)
    } catch (err) {
      setBusy((b) => ({ ...b, [panel]: false }))
      notify(title, { state: 'failed', detail: err instanceof Error ? err.message : undefined })
    }
  }

  // Clicking any action while the player is offline just toasts — the command
  // would not reach the client. Returns true when it handled the offline case.
  const blockedOffline = (title: string): boolean => {
    if (online) return false
    notify(title, { state: 'offline' })
    return true
  }

  const sendPreset = (row: ActionRow): void => {
    if (blockedOffline(row.title)) return
    if (!row.presetReady(messages)) {
      toast({ variant: 'warning', title: row.title, body: 'No preset message set. Add it in Customize → Look → Messages.' })
      return
    }
    void dispatch(row.panel, row.title, row.action, row.build(row.presetVals(messages)))
  }
  const openCompose = (row: ActionRow): void => {
    if (blockedOffline(row.title)) return
    setCompose(row)
  }
  const submitCompose = (row: ActionRow, vals: ComposeVals): void => {
    setCompose(null)
    void dispatch(row.panel, row.title, row.action, row.build(vals))
  }
  const sendLock = (kind: 'disable_chat' | 'anti_close', label: string, enabled: boolean): void => {
    if (blockedOffline(label)) return
    setLock((l) => ({ ...l, [kind]: enabled }))
    void dispatch(kind, label, kind, { kind, enabled })
  }

  return (
    <div className="flex flex-col gap-2">
      {(['Display', 'Run', 'Server'] as const).map((group) => (
        <div key={group} className="flex flex-col gap-2">
          <span className="text-xs font-bold uppercase tracking-[.04em] text-muted">{group}</span>
          {ROWS.filter((r) => r.group === group).map((row) => (
            <ActionRowBox key={row.panel} title={row.title} desc={row.desc}>
              {row.hasPreset && (
                <IconButton
                  aria-label={`Send preset ${row.title}`}
                  title="Send the preset message"
                  disabled={busy[row.panel] === true}
                  onClick={() => sendPreset(row)}
                >
                  <Icon icon={Send} size={16} />
                </IconButton>
              )}
              <IconButton
                aria-label={`Compose ${row.title}`}
                title="Write a message now"
                disabled={busy[row.panel] === true}
                onClick={() => openCompose(row)}
              >
                <Icon icon={SquarePen} size={16} />
              </IconButton>
            </ActionRowBox>
          ))}
        </div>
      ))}

      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-[.04em] text-muted">Restrictions</span>
        <RestrictionRow
          label="Disable chat"
          desc="Block the player from sending chat."
          lastSent={lock.disable_chat}
          onSet={(enabled) => sendLock('disable_chat', 'Disable chat', enabled)}
        />
        <RestrictionRow
          label="Anti-close"
          desc="Block in-game close paths (chat, menus, movement, window X / Alt+F4). It cannot block the OS (Task Manager / force-quit)."
          lastSent={lock.anti_close}
          onSet={(enabled) => sendLock('anti_close', 'Anti-close', enabled)}
        />
      </div>

      {compose && <ComposeDialog row={compose} onClose={() => setCompose(null)} onSubmit={(v) => submitCompose(compose, v)} />}
    </div>
  )
}

// One action row: title + description on the left, buttons on the right. Matches
// the Reverse Proxy "Messages" row layout.
function ActionRowBox({ title, desc, children }: {
  title: string
  desc: string
  children: ReactNode
}): JSX.Element {
  return (
    <div className="flex items-center justify-between gap-4 rounded-sm border border-border bg-surface-2 p-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-bold text-text">{title}</span>
        <span className="text-xs text-muted">{desc}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </div>
  )
}

function ComposeDialog({ row, onClose, onSubmit }: {
  row: ActionRow
  onClose: () => void
  onSubmit: (v: ComposeVals) => void
}): JSX.Element {
  const [vals, setVals] = useState<ComposeVals>({ ...empty })
  const valid =
    row.form === 'title' ? vals.title.trim() !== ''
    : row.form === 'kick' ? true
    : vals.text.trim() !== ''
  const label = row.form === 'kick' ? 'Kick' : row.form === 'connect' ? 'Connect' : 'Send'

  return (
    <Modal open onClose={onClose} title={row.title}>
      <div className="flex flex-col gap-3">
        <span className="text-xs text-muted">{row.desc}</span>
        {row.form === 'title' ? (
          <>
            <Input aria-label="Title" placeholder="Title" value={vals.title} onChange={(e) => setVals((v) => ({ ...v, title: e.target.value }))} />
            <Input aria-label="Subtitle" placeholder="Subtitle (optional)" value={vals.subtitle} onChange={(e) => setVals((v) => ({ ...v, subtitle: e.target.value }))} />
          </>
        ) : (
          <Input
            aria-label={row.title}
            placeholder={
              row.form === 'command' ? '/home (slash optional)'
              : row.form === 'kick' ? 'Kick message (optional)'
              : row.form === 'connect' ? 'host or host:port'
              : 'Message'
            }
            value={vals.text}
            onChange={(e) => setVals((v) => ({ ...v, text: e.target.value }))}
            onKeyDown={(e) => { if (e.key === 'Enter' && valid) { e.preventDefault(); onSubmit(vals) } }}
          />
        )}
        <div className="mt-1 flex justify-end">
          <Button type="button" onClick={() => onSubmit(vals)} disabled={!valid}>{label}</Button>
        </div>
      </div>
    </Modal>
  )
}

function RestrictionRow({ label, desc, lastSent, onSet }: {
  label: string
  desc: string
  lastSent: boolean | null
  onSet: (enabled: boolean) => void
}): JSX.Element {
  return (
    <div className="flex items-center justify-between gap-4 rounded-sm border border-border bg-surface-2 p-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-bold text-text">{label}</span>
        <span className="text-xs text-muted">{desc}</span>
      </div>
      <div className="flex shrink-0 gap-1">
        {([true, false] as const).map((on) => (
          <button
            key={String(on)}
            type="button"
            aria-label={`${label} ${on ? 'On' : 'Off'}`}
            aria-pressed={lastSent === on}
            onClick={() => onSet(on)}
            className={cn('focus-ring rounded-sm border px-2 py-1 text-xs', lastSent === on ? 'border-primary bg-primary/10 text-text' : 'border-border text-muted')}
          >
            {on ? 'On' : 'Off'}
          </button>
        ))}
      </div>
    </div>
  )
}
