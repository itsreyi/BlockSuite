import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Plus, X, Undo2 } from 'lucide-react'
import type { ForwardingMode, ReverseProxyConfig } from '../../../shared/reverseProxy'
import { forwardingNeedsSecret } from '../../../shared/reverseProxy'
import type { CaptureCommandMode, CaptureConfig } from '../../../shared/capture'
import { Modal } from '../ui/Modal'
import { NavTab, onTabListKeyDown } from '../ui/NavTab'
import { Button, IconButton } from '../ui/Button'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { Icon } from '../ui/Icon'
import { CheckOption } from '../ui/CheckOption'
import { useToast } from '../ui/toast'
import { motdRunsToMiniMessage } from './motdMini'

type Category = 'look' | 'capture' | 'compatibility' | 'forwarding'
const CATEGORIES: { key: Category; label: string }[] = [
  { key: 'look', label: 'Look' },
  { key: 'capture', label: 'Capture' },
  { key: 'compatibility', label: 'Compatibility' },
  { key: 'forwarding', label: 'Forwarding' }
]
const MODES: { value: CaptureCommandMode; label: string }[] = [
  { value: 'all', label: 'Capture all commands' },
  { value: 'selected', label: 'Only selected commands' },
  { value: 'all_with_focus', label: 'All commands, watch selected' }
]
// Hide the native number-input spin arrows.
const NO_SPIN = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

// The editable form as one comparable value, used to detect unsaved changes.
interface FormValues {
  motd: string
  maxPlayers: string
  onlinePlayers: string
  kickMessage: string
  whitelistEnabled: boolean
  whitelist: string[]
  whitelistMessage: string
  iconDataUri: string | undefined
  onlineMode: boolean
  viaEnabled: boolean
  forwardingMode: ForwardingMode
  forwardingSecret: string
  mode: CaptureCommandMode
  commands: string[]
}
// Stable key for equality (undefined icon → null so the field always serializes).
const keyOf = (v: FormValues): string => JSON.stringify({ ...v, iconDataUri: v.iconDataUri ?? null })
function valuesFromConfig(rp: ReverseProxyConfig, cap: CaptureConfig): FormValues {
  return {
    motd: rp.motd ?? '',
    maxPlayers: typeof rp.maxPlayers === 'number' ? String(rp.maxPlayers) : '',
    onlinePlayers: typeof rp.onlinePlayers === 'number' ? String(rp.onlinePlayers) : '',
    kickMessage: rp.kickMessage ?? '',
    whitelistEnabled: rp.whitelistEnabled ?? false,
    whitelist: rp.whitelist ?? [],
    whitelistMessage: rp.whitelistMessage ?? '',
    iconDataUri: rp.iconDataUri,
    onlineMode: rp.onlineMode ?? true,
    viaEnabled: rp.viaEnabled ?? false,
    forwardingMode: rp.forwardingMode,
    forwardingSecret: rp.forwardingSecret ?? '',
    mode: cap.captureCommands,
    commands: cap.selectedCommands
  }
}

export function CustomizeModal({ open, onClose }: { open: boolean; onClose: () => void }): JSX.Element {
  const { toast } = useToast()
  const [category, setCategory] = useState<Category>('look')
  const [rpConfig, setRpConfig] = useState<ReverseProxyConfig | null>(null)
  const [motd, setMotd] = useState('')
  const [maxPlayers, setMaxPlayers] = useState('')
  const [onlinePlayers, setOnlinePlayers] = useState('')
  const [kickMessage, setKickMessage] = useState('')
  const [whitelistEnabled, setWhitelistEnabled] = useState(false)
  const [whitelist, setWhitelist] = useState<string[]>([])
  const [whitelistDraft, setWhitelistDraft] = useState('')
  const [whitelistMessage, setWhitelistMessage] = useState('')
  const [iconDataUri, setIconDataUri] = useState<string | undefined>(undefined)
  const [onlineMode, setOnlineMode] = useState(true)
  const [viaEnabled, setViaEnabled] = useState(false)
  const [forwardingMode, setForwardingMode] = useState<ForwardingMode>('none')
  const [forwardingSecret, setForwardingSecret] = useState('')
  const [mode, setMode] = useState<CaptureCommandMode>('all')
  const [commands, setCommands] = useState<string[]>([])
  const [commandDraft, setCommandDraft] = useState('')
  const [messagesOpen, setMessagesOpen] = useState(false)
  // Baseline = the last loaded/saved form value; used to detect unsaved changes.
  const [baseline, setBaseline] = useState('')
  const loadedValuesRef = useRef<FormValues | null>(null)

  const applyValues = (v: FormValues): void => {
    setMotd(v.motd)
    setMaxPlayers(v.maxPlayers)
    setOnlinePlayers(v.onlinePlayers)
    setKickMessage(v.kickMessage)
    setWhitelistEnabled(v.whitelistEnabled)
    setWhitelist(v.whitelist)
    setWhitelistMessage(v.whitelistMessage)
    setIconDataUri(v.iconDataUri)
    setOnlineMode(v.onlineMode)
    setViaEnabled(v.viaEnabled)
    setForwardingMode(v.forwardingMode)
    setForwardingSecret(v.forwardingSecret)
    setMode(v.mode)
    setCommands(v.commands)
  }

  useEffect(() => {
    if (!open) { setMessagesOpen(false); return }
    let ignore = false
    Promise.all([
      window.api.reverseProxy.getConfig().catch(() => null),
      window.api.capture.getConfig().catch(() => null)
    ]).then(([rp, cap]) => {
      if (ignore || !rp) return
      const capCfg: CaptureConfig = cap ?? { captureCommands: 'all', selectedCommands: [] }
      setRpConfig(rp)
      const v = valuesFromConfig(rp, capCfg)
      loadedValuesRef.current = v
      applyValues(v)
      setBaseline(keyOf(v))
    }).catch(() => { /* keep defaults */ })
    return () => { ignore = true }
  }, [open])

  const current: FormValues = {
    motd, maxPlayers, onlinePlayers, kickMessage, whitelistEnabled, whitelist, whitelistMessage,
    iconDataUri, onlineMode, viaEnabled, forwardingMode, forwardingSecret, mode, commands
  }
  const dirty = rpConfig !== null && baseline !== '' && keyOf(current) !== baseline
  const reset = (): void => {
    if (loadedValuesRef.current) applyValues(loadedValuesRef.current)
  }

  const save = async (): Promise<void> => {
    if (!rpConfig) return
    const n = parseInt(maxPlayers, 10)
    const parsedMax = Number.isInteger(n) && n >= 1 ? n : undefined
    const onlineN = parseInt(onlinePlayers, 10)
    const parsedOnline = Number.isInteger(onlineN) && onlineN >= 0 ? onlineN : undefined
    try {
      await window.api.reverseProxy.saveConfig({
        ...rpConfig,
        onlineMode,
        motd: motd.trim() === '' ? undefined : motd,
        maxPlayers: parsedMax,
        onlinePlayers: parsedOnline,
        kickMessage: kickMessage.trim() === '' ? undefined : kickMessage.trim(),
        whitelistEnabled,
        whitelist,
        whitelistMessage: whitelistMessage.trim() === '' ? undefined : whitelistMessage.trim(),
        viaEnabled,
        iconDataUri,
        forwardingMode,
        forwardingSecret: forwardingSecret.trim() === '' ? null : forwardingSecret
      })
      await window.api.capture.saveConfig({ captureCommands: mode, selectedCommands: commands })
      // Saved is the new baseline — the form is no longer dirty.
      loadedValuesRef.current = current
      setBaseline(keyOf(current))
      toast({ variant: 'success', title: 'Settings saved' })
    } catch (err) {
      toast({ variant: 'error', title: 'Save failed', body: err instanceof Error ? err.message : 'Failed to save.' })
    }
  }

  const copyFromDestination = async (): Promise<void> => {
    if (!rpConfig) return
    const s = await window.api.reverseProxy.pingDestination(rpConfig.destinationHost, rpConfig.destinationPort)
    if (!s.reachable) { toast({ variant: 'error', title: 'Destination unreachable', body: s.error ?? 'Destination unreachable.' }); return }
    // Copy the MOTD 1:1 (colours/formatting/spacing) by re-serializing the decoded
    // runs to MiniMessage; fall back to the plain text if no styled runs.
    setMotd(s.motdRuns && s.motdRuns.length > 0 ? motdRunsToMiniMessage(s.motdRuns) : (s.motd ?? ''))
    setMaxPlayers(typeof s.playersMax === 'number' ? String(s.playersMax) : '')
    setOnlinePlayers(typeof s.playersOnline === 'number' ? String(s.playersOnline) : '')
    if (typeof s.favicon === 'string' && s.favicon.startsWith('data:image/')) setIconDataUri(s.favicon)
  }

  const chooseIcon = async (): Promise<void> => {
    const uri = await window.api.reverseProxy.chooseIcon()
    if (uri) setIconDataUri(uri)
  }

  const addCommand = (): void => {
    const c = commandDraft.trim().replace(/^\//, '')
    setCommandDraft('')
    if (c === '' || commands.includes(c)) return
    setCommands([...commands, c])
  }
  const removeCommand = (i: number): void => setCommands(commands.filter((_, idx) => idx !== i))

  const addWhitelist = (): void => {
    const u = whitelistDraft.trim()
    setWhitelistDraft('')
    if (u === '' || whitelist.some((w) => w.toLowerCase() === u.toLowerCase())) return
    setWhitelist([...whitelist, u])
  }
  const removeWhitelist = (i: number): void => setWhitelist(whitelist.filter((_, idx) => idx !== i))

  const showCommands = mode === 'selected' || mode === 'all_with_focus'
  const needsSecret = forwardingNeedsSecret(forwardingMode)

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
      {!rpConfig && <p className="mb-3 text-sm text-muted">Set a destination first to customize the proxy.</p>}
      <div role="tablist" aria-label="Customize categories" className="mb-4 flex flex-wrap gap-1" onKeyDown={onTabListKeyDown}>
        {CATEGORIES.map((c) => (
          <NavTab
            key={c.key}
            id={`cust-tab-${c.key}`}
            controls="cust-tabpanel"
            label={c.label}
            active={category === c.key}
            onClick={() => setCategory(c.key)}
          />
        ))}
      </div>

      <div id="cust-tabpanel" role="tabpanel" aria-labelledby={`cust-tab-${category}`} tabIndex={0} className="-mx-2 h-[380px] overflow-y-auto px-2">
        <div className="flex flex-col gap-3">
        {category === 'look' && (
          <>
            <label className="text-xs text-muted" htmlFor="cust-motd">MOTD</label>
            <Input id="cust-motd" value={motd} onChange={(e) => setMotd(e.target.value)} />
            <div className="flex gap-3">
              <div className="flex flex-1 flex-col gap-1">
                <label className="text-xs text-muted" htmlFor="cust-online-players">Online player</label>
                <Input id="cust-online-players" type="number" className={NO_SPIN} value={onlinePlayers} onChange={(e) => setOnlinePlayers(e.target.value)} placeholder="destination" />
              </div>
              <div className="flex flex-1 flex-col gap-1">
                <label className="text-xs text-muted" htmlFor="cust-max-players">Max player</label>
                <Input id="cust-max-players" type="number" className={NO_SPIN} value={maxPlayers} onChange={(e) => setMaxPlayers(e.target.value)} placeholder="destination" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" type="button" onClick={copyFromDestination} disabled={!rpConfig}>Copy from destination</Button>
            </div>
            <div className="flex items-center gap-2">
              {iconDataUri
                ? <img className="h-12 w-12 rounded-sm border border-border" src={iconDataUri} alt="server icon preview" />
                : <span className="h-12 w-12 rounded-sm border border-dashed border-secondary" aria-hidden="true" />}
              <Button variant="ghost" size="sm" type="button" onClick={chooseIcon}>Choose icon…</Button>
              <Button variant="ghost" size="sm" type="button" onClick={() => setIconDataUri(undefined)} disabled={!iconDataUri}>Clear icon</Button>
            </div>

            {/* Messages: opens a dedicated editor. Home for all player-facing
                messages (kick, and more later). */}
            <div className="mt-1 flex items-center justify-between gap-4 rounded-sm border border-border bg-surface-2 p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-bold text-text">Messages</span>
                <span className="text-xs text-muted">Player-facing messages.</span>
              </div>
              <Button variant="ghost" size="sm" type="button" className="shrink-0" onClick={() => setMessagesOpen(true)}>Edit</Button>
            </div>
          </>
        )}

        {category === 'capture' && (
          <>
            <p className="text-xs text-muted">Chat and connect/disconnect are always captured. This controls command capture only.</p>
            <div className="flex flex-col gap-2">
              {MODES.map((m) => (
                <CheckOption key={m.value} type="radio" name="capture-mode" checked={mode === m.value} onChange={() => setMode(m.value)}>
                  {m.label}
                </CheckOption>
              ))}
            </div>
            {showCommands && (
              <div>
                <label htmlFor="cust-command-add" className="text-xs text-muted">Selected commands (without the leading slash)</label>
                <div className="mt-1 flex gap-2">
                  <Input
                    id="cust-command-add"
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
          </>
        )}

        {category === 'compatibility' && (
          <>
            <CheckOption type="checkbox" checked={onlineMode} onChange={() => setOnlineMode((v) => !v)}>
              Online mode (premium authentication)
            </CheckOption>
            {!onlineMode && (
              <p role="alert" className="text-xs text-error">
                Offline mode lets any username connect without Mojang authentication — only use it if you understand the risk.
              </p>
            )}
            <CheckOption type="checkbox" checked={viaEnabled} onChange={() => setViaEnabled((v) => !v)}>
              Version compatibility (ViaVersion + ViaBackwards)
            </CheckOption>

            <CheckOption type="checkbox" checked={whitelistEnabled} onChange={() => setWhitelistEnabled((v) => !v)}>
              Whitelist (only listed players can connect)
            </CheckOption>
            {whitelistEnabled && (
              <div>
                <label htmlFor="cust-whitelist-add" className="text-xs text-muted">Allowed usernames</label>
                <div className="mt-1 flex gap-2">
                  <Input
                    id="cust-whitelist-add"
                    value={whitelistDraft}
                    placeholder="e.g. Notch"
                    onChange={(e) => setWhitelistDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addWhitelist() } }}
                  />
                  <button type="button" aria-label="Add username" onClick={addWhitelist} className="focus-ring inline-flex h-[38px] shrink-0 items-center justify-center rounded-sm border border-border bg-surface-2 px-3 text-text hover:border-secondary"><Icon icon={Plus} size={16} /></button>
                </div>
                {whitelist.length > 0 && (
                  <ul className="mt-2 flex list-none flex-wrap gap-2 pl-0">
                    {whitelist.map((u, i) => (
                      <li key={u} className="flex items-center gap-1 rounded-sm border border-border bg-surface-2 px-2 py-1 text-sm text-text">
                        {u}
                        <button type="button" aria-label={`Remove ${u}`} onClick={() => removeWhitelist(i)} className="focus-ring inline-flex items-center justify-center rounded-sm text-muted hover:text-error">
                          <Icon icon={X} size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-xs text-muted">Customize the rejection message in Look → Messages.</p>
              </div>
            )}
          </>
        )}

        {category === 'forwarding' && (
          <>
            <label className="text-xs text-muted" htmlFor="cust-forwarding">Forwarding</label>
            <Select id="cust-forwarding" value={forwardingMode} onChange={(e) => setForwardingMode(e.target.value as ForwardingMode)}>
              <option value="none">None</option>
              <option value="legacy">Legacy</option>
              <option value="modern">Modern</option>
            </Select>
            {needsSecret && (
              <>
                <label className="text-xs text-muted" htmlFor="cust-secret">Secret</label>
                <Input id="cust-secret" value={forwardingSecret} onChange={(e) => setForwardingSecret(e.target.value)} />
                <p role="alert" className="text-xs text-error">
                  This forwarding mode requires you to control the destination server's configuration too.
                </p>
              </>
            )}
          </>
        )}

        </div>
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
        <Button type="button" onClick={save} disabled={!rpConfig}>Save</Button>
      </div>
    </Modal>

    <Modal open={messagesOpen} onClose={() => setMessagesOpen(false)} title="Messages">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted" htmlFor="msg-kick">Kick message</label>
          <Input id="msg-kick" value={kickMessage} onChange={(e) => setKickMessage(e.target.value)} placeholder="<red>You were kicked." />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted" htmlFor="msg-whitelist">Whitelist message</label>
          <Input id="msg-whitelist" value={whitelistMessage} onChange={(e) => setWhitelistMessage(e.target.value)} placeholder="<red>You are not whitelisted." />
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button type="button" onClick={() => setMessagesOpen(false)}>Done</Button>
      </div>
    </Modal>
    </>
  )
}
