import type { JSX } from 'react'
import { Package } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import type { MergedMod } from './modinjectMods'

// The eye modal for a box (Active or Revoked): the mods with their full detail,
// and the only place the owner can revoke an active mod or delete a revoked one
// from memory.
export function ModDetailsModal({ open, onClose, title, mods, action, onAction, busyId }: {
  open: boolean
  onClose: () => void
  title: string
  mods: MergedMod[]
  action: 'revoke' | 'delete'
  onAction: (id: string) => void
  busyId: string | null
}): JSX.Element {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {/* Fixed-height scrolling body so the panel does not resize with the number
          of mods. Height is chosen so the WHOLE modal matches the Mod Injector
          Customize modal, which adds a tab strip (~40px) above and a footer
          (~52px) below its own 380px body: 380 + 40 + 52 = 472. */}
      <div className="-mx-2 h-[472px] overflow-y-auto px-2">
        {mods.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">Nothing here yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {mods.map((m) => (
            <div key={m.id} data-testid="mod-detail" className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3">
              <div className="flex items-center gap-3">
                {m.iconDataUri
                  ? <img src={m.iconDataUri} alt="" className="h-8 w-8 shrink-0 rounded" />
                  : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-bg text-muted"><Icon icon={Package} size={16} /></span>}
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{m.name}</span>
                  <span className="truncate text-xs text-muted">{m.version ? `v${m.version}` : 'version unknown'}{m.label ? ` · ${m.label}` : ''}</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busyId === m.id}
                  onClick={() => onAction(m.id)}
                >
                  {action === 'revoke' ? 'Revoke' : 'Delete'}
                </Button>
              </div>
              <div className="flex flex-col gap-1 border-t border-border pt-2 text-xs text-muted">
                <div className="flex justify-between gap-3"><span>Wildcard</span><span className="truncate">{m.wildcard}</span></div>
                <div className="flex justify-between gap-3"><span>Token</span><span className="truncate font-mono">{m.id}</span></div>
                <div className="flex justify-between gap-3"><span>Created</span><span>{m.createdAt}</span></div>
                {m.revokedAt && <div className="flex justify-between gap-3"><span>Revoked</span><span>{m.revokedAt}</span></div>}
                {!m.known && <p className="italic">Injected on another device.</p>}
              </div>
            </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
