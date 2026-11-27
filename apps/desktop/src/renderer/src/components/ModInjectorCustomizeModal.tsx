import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Plus, X, Undo2 } from 'lucide-react'
import type { CaptureCommandMode, CaptureConfig } from '../../../shared/capture'
import type { ModinjectSettings, ModinjectActionMessages } from '../../../shared/modinjectSettings'
import { EMPTY_MODINJECT_MESSAGES } from '../../../shared/modinjectSettings'
import { Modal } from '../ui/Modal'
import { NavTab, onTabListKeyDown } from '../ui/NavTab'
import { Button, IconButton } from '../ui/Button'
import { Input } from '../ui/Input'
import { Icon } from '../ui/Icon'
import { CheckOption } from '../ui/CheckOption'
import { useToast } from '../ui/toast'
import { withLeadingSlash } from '../capture/policyForm'

const stripSlash = (c: string): string => c.replace(/^\//, '')

type Category = 'look' | 'capture'
const CATEGORIES: { key: Category; label: string }[] = [
  { key: 'look', label: 'Look' },
  { key: 'capture', label: 'Capture' }
]
const MODES: { value: CaptureCommandMode; label: string }[] = [
  { value: 'all', label: 'Show all commands' },
  { value: 'selected', label: 'Show only selected commands' },
  { value: 'all_with_focus', label: 'Show all commands (watch selected)' }
]

// The editable form as one comparable value, used to detect unsaved changes.
interface FormValues {
  requireConsent: boolean
  mode: CaptureCommandMode
  commands: string[]
  messages: ModinjectActionMessages
}
const keyOf = (v: FormValues): string => JSON.stringify(v)

// The preset message fields shown in the Look → Messages editor.
const MESSAGE_FIELDS: { key: keyof ModinjectActionMessages; label: string; placeholder: string }[] = [
  { key: 'displayTitle', label: 'Display · title', placeholder: 'Title' },
  { key: 'displaySubtitle', label: 'Display · subtitle', placeholder: 'Subtitle (optional)' },
  { key: 'displayActionbar', label: 'Display · action bar', placeholder: 'Action-bar line' },
  { key: 'displayChat', label: 'Display · chat', placeholder: 'Chat line' },
  { key: 'runChat', label: 'Run · chat', placeholder: 'Message sent as the player' },
  { key: 'runCommand', label: 'Run · command', placeholder: '/home (slash optional)' },
  { key: 'kick', label: 'Kick · reason', placeholder: 'Kick message (optional)' }
]

// Customize modal for the Mod Injector, mirroring the Reverse Proxy one: a
// fixed-height tabbed body, an unsaved-change close guard, and a revert button.
// "Look" is a placeholder for now; "Capture" holds the in-game consent toggle
// (the liability disclaimer shows only the first time it is turned off) and the
// event view filter (selected commands edited inline, as in Reverse Proxy).
export function ModInjectorCustomizeModal({ open, onClose, onSaved }: {
  open: boolean
  onClose: () => void
  onSaved?: () => void
}): JSX.Element {
  const { toast } = useToast()
  const [tab, setTab] = useState<Category>('capture')

  const [requireConsent, setRequireConsent] = useState(true)
  const [disclaimerAck, setDisclaimerAck] = useState(false)
  const [ackNow, setAckNow] = useState(false)
  const [mode, setMode] = useState<CaptureCommandMode>('all')
  const [commands, setCommands] = useState<string[]>([])
  const [commandDraft, setCommandDraft] = useState('')
  const [messages, setMessages] = useState<ModinjectActionMessages>({ ...EMPTY_MODINJECT_MESSAGES })
  const [messagesOpen, setMessagesOpen] = useState(false)
  // The liability disclaimer, shown as a full-overlay Accept/Decline modal the
  // first time consent is turned off (once acknowledged, toggling is silent).
  const [confirmOpen, setConfirmOpen] = useState(false)
  // Baseline = the last loaded/saved form value; used to detect unsaved changes.
  const [baseline, setBaseline] = useState('')
  const loadedValuesRef = useRef<FormValues | null>(null)

  const applyValues = (v: FormValues): void => {
    setRequireConsent(v.requireConsent)
    setMode(v.mode)
    setCommands(v.commands)
    setMessages(v.messages)
  }

  useEffect(() => {
    if (!open) { setMessagesOpen(false); setConfirmOpen(false); return }
    setTab('capture'); setAckNow(false); setCommandDraft(''); setConfirmOpen(false)
    let ignore = false
    Promise.all([
      window.api.modinject.getSettings().catch(() => null),
      window.api.modinject.getViewPolicy().catch(() => null)
    ]).then(([s, p]) => {
      if (ignore) return
      setDisclaimerAck(s?.consentDisclaimerAck ?? false)
      const v: FormValues = {
        requireConsent: s?.requireConsent ?? true,
        mode: p?.captureCommands ?? 'all',
        commands: (p?.selectedCommands ?? []).map(stripSlash),
        messages: s?.messages ?? { ...EMPTY_MODINJECT_MESSAGES }
      }
      loadedValuesRef.current = v
      applyValues(v)
      setBaseline(keyOf(v))
    }).catch(() => { /* defaults */ })
    return () => { ignore = true }
  }, [open])

  const current: FormValues = { requireConsent, mode, commands, messages }
  const dirty = baseline !== '' && keyOf(current) !== baseline
  const reset = (): void => {
    if (loadedValuesRef.current) { applyValues(loadedValuesRef.current); setAckNow(false) }
  }

  const addCommand = (): void => {
    const t = stripSlash(commandDraft.trim())
    if (t === '' || commands.includes(t)) { setCommandDraft(''); return }
    setCommands((cs) => [...cs, t]); setCommandDraft('')
  }
  const removeCommand = (i: number): void => setCommands((cs) => cs.filter((_, j) => j !== i))

  // Toggling the consent checkbox: turning it OFF always opens the disclaimer
  // modal (Accept/Decline); turning it back ON is immediate.
  const toggleConsent = (): void => {
    if (!requireConsent) { setRequireConsent(true); return }
    setConfirmOpen(true)
  }
  const acceptDisclaimer = (): void => { setAckNow(true); setRequireConsent(false); setConfirmOpen(false) }
  const declineDisclaimer = (): void => { setConfirmOpen(false) }

  const showCommands = mode === 'selected' || mode === 'all_with_focus'

  const save = async (): Promise<void> => {
    const nextAck = disclaimerAck || ackNow
    const settings: ModinjectSettings = { requireConsent, consentDisclaimerAck: nextAck, messages }
    const policy: CaptureConfig = { captureCommands: mode, selectedCommands: withLeadingSlash(commands) }
    await Promise.all([
      window.api.modinject.saveSettings(settings).catch(() => { /* best effort */ }),
      window.api.modinject.saveViewPolicy(policy).catch(() => { /* best effort */ })
    ])
    // Saved is the new baseline — the form is no longer dirty.
    setDisclaimerAck(nextAck)
    loadedValuesRef.current = current
    setBaseline(keyOf(current))
    onSaved?.()
    toast({ variant: 'success', title: 'Settings saved' })
  }

  // Block closing while there are unsaved changes: tell the user to save or
  // restore first (the reset button does the restore).
  const handleClose = (): void => {
    if (dirty) {
      toast({ variant: 'warning', title: 'Unsaved changes', body: 'Save your changes or restore them before closing.' })
      return
    }
    onClose()
  }

  return (
    <>
    <Modal open={open} onClose={handleClose} title="Customize">
      <div role="tablist" aria-label="Customize sections" className="mb-4 flex gap-1" onKeyDown={onTabListKeyDown}>
        {CATEGORIES.map((c) => (
          <NavTab
            key={c.key}
            id={`mi-cust-tab-${c.key}`}
            controls="mi-cust-tabpanel"
            label={c.label}
            active={tab === c.key}
            onClick={() => setTab(c.key)}
          />
        ))}
      </div>

      <div id="mi-cust-tabpanel" role="tabpanel" aria-labelledby={`mi-cust-tab-${tab}`} tabIndex={0} className="-mx-2 h-[380px] overflow-y-auto px-2">
        {tab === 'look' && (
          <div className="flex flex-col gap-3">
            {/* Preset messages for the player Actions, edited in a nested modal
                (the same pattern as the Reverse Proxy Look → Messages editor). */}
            <div className="flex items-center justify-between gap-4 rounded-sm border border-border bg-surface-2 p-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-bold text-text">Messages</span>
                <span className="text-xs text-muted">Preset messages for the player Actions (Display, Run, Kick).</span>
              </div>
              <Button variant="ghost" size="sm" type="button" className="shrink-0" onClick={() => setMessagesOpen(true)}>Edit</Button>
            </div>
          </div>
        )}

        {tab === 'capture' && (
          <div className="flex flex-col gap-3">
            <CheckOption type="checkbox" checked={requireConsent} onChange={toggleConsent}>
              Show in-game consent screen (players must accept)
            </CheckOption>

            <p className="text-xs text-muted">Chat and connect/disconnect are always captured. This controls command capture only.</p>
            <div className="flex flex-col gap-2">
              {MODES.map((m) => (
                <CheckOption key={m.value} type="radio" name="modinject-view-mode" checked={mode === m.value} onChange={() => setMode(m.value)}>
                  {m.label}
                </CheckOption>
              ))}
            </div>
            {showCommands && (
              <div>
                <label htmlFor="mi-command-add" className="text-xs text-muted">Selected commands (without the leading slash)</label>
                <div className="mt-1 flex gap-2">
                  <Input
                    id="mi-command-add"
                    value={commandDraft}
                    placeholder="e.g. gamemode"
                    onChange={(e) => setCommandDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCommand() } }}
                  />
                  <button type="button" aria-label="Add command" onClick={addCommand} className="focus-ring inline-flex h-[38px] shrink-0 items-center justify-center rounded-sm border border-border bg-surface-2 px-3 text-text hover:border-secondary"><Icon icon={Plus} size={16} /></button>
                </div>
                {commands.length > 0 && (
                  <ul className="mt-2 flex list-none flex-wrap gap-2 pl-0">
                    {commands.map((c, i) => (
                      <li key={c} className="flex items-center gap-1 rounded-sm border border-border bg-surface-2 px-2 py-1 text-sm text-text">
                        <span className="font-mono">/{c}</span>
                        <button type="button" aria-label={`Remove ${c}`} onClick={() => removeCommand(i)} className="focus-ring inline-flex items-center justify-center rounded-sm text-muted hover:text-error">
                          <Icon icon={X} size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <IconButton
          type="button"
          aria-label="Restore changes"
          onClick={reset}
          disabled={!dirty}
          className="h-9 w-9 hover:border-error hover:text-error"
        >
          <Icon icon={Undo2} size={16} />
        </IconButton>
        <Button type="button" onClick={() => void save()}>Save</Button>
      </div>
    </Modal>

    <Modal open={confirmOpen} onClose={declineDisclaimer} title="Consent screen off">
      {/* Fixed-height body so the modal is the same size as the Customize one
          (its tab strip + 380px body + footer). */}
      <div role="alert" className="-mx-2 h-[420px] overflow-y-auto px-2 text-[15px] leading-relaxed text-text">
        <div className="flex flex-col gap-4">
          <p>
            With the in-game consent screen off, every player who runs this build is
            recorded <strong>without being asked first</strong>, and the data is sent
            to your Block Suite account. You can also view their screen, read their
            coordinates and run commands as them, all without their knowledge.
          </p>
          <div className="flex flex-col gap-2">
            <span className="font-bold">What gets captured</span>
            <ul className="flex list-disc flex-col gap-1 pl-5">
              <li>Chat and commands</li>
              <li>Servers they join</li>
              <li>Username and skin</li>
              <li>Approximate location, from their IP address</li>
              <li>Their screen, if live screen watch is enabled</li>
              <li>Their in-game coordinates, if live coordinates is enabled</li>
            </ul>
          </div>
          <p>
            You, not Block Suite, are responsible for telling your players what you
            collect and for meeting any consent or disclosure rules that apply to you.
          </p>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" type="button" onClick={declineDisclaimer}>Decline</Button>
        <Button variant="danger" type="button" onClick={acceptDisclaimer}>Accept</Button>
      </div>
    </Modal>

    <Modal open={messagesOpen} onClose={() => setMessagesOpen(false)} title="Messages">
      <div className="-mx-2 flex max-h-[380px] flex-col gap-3 overflow-y-auto px-2">
        {MESSAGE_FIELDS.map((f) => (
          <div key={f.key} className="flex flex-col gap-1">
            <label className="text-xs text-muted" htmlFor={`mi-msg-${f.key}`}>{f.label}</label>
            <Input
              id={`mi-msg-${f.key}`}
              value={messages[f.key]}
              placeholder={f.placeholder}
              onChange={(e) => setMessages((m) => ({ ...m, [f.key]: e.target.value }))}
            />
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-end">
        <Button type="button" onClick={() => setMessagesOpen(false)}>Done</Button>
      </div>
    </Modal>
    </>
  )
}
