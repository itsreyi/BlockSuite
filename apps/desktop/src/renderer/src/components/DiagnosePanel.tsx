import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { CircleCheck, CircleX, TriangleAlert, CircleMinus } from 'lucide-react'
import type { DiagnoseResult, DiagnoseStepId, StepStatus } from '../../../shared/diagnostics'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Skeleton } from '../ui/Skeleton'
import { DiagnosisView } from './DiagnosisView'

const LABEL: Record<DiagnoseStepId, string> = { local: 'This PC', dns: 'Address', connect: 'Connection', minecraft: 'Minecraft server', login: 'Login check' }
const ICON: Record<StepStatus, { icon: typeof CircleCheck; cls: string }> = {
  ok: { icon: CircleCheck, cls: 'text-success' },
  warning: { icon: TriangleAlert, cls: 'text-warning' },
  error: { icon: CircleX, cls: 'text-error' },
  skipped: { icon: CircleMinus, cls: 'text-muted' }
}

const SUMMARY: Record<'running' | DiagnoseResult['verdict'], { text: string; cls: string }> = {
  running: { text: 'Checking…', cls: 'text-muted' },
  ok: { text: 'Ready to go online', cls: 'text-success' },
  warning: { text: 'Ready, with warnings', cls: 'text-warning' },
  error: { text: 'Problems found', cls: 'text-error' }
}

export function DiagnosePanel({ open, onClose, mode, onGoAnyway, onFix, initial, destination }: {
  open: boolean; onClose: () => void; mode: 'inspect' | 'gate'; onGoAnyway?: () => void; onFix?: () => void; initial?: DiagnoseResult
  /** The destination on screen; checked instead of the saved one. */
  destination?: { destinationHost: string; destinationPort: number }
}): JSX.Element | null {
  // Read at open time only: typing while the panel is open must not re-run it.
  const destRef = useRef(destination)
  destRef.current = destination
  const [ran, setRan] = useState<DiagnoseResult | null>(null)
  // Bumped by "Run again" to repeat the check without closing the panel.
  const [runKey, setRunKey] = useState(0)
  // A result handed in (the Go Online gate) wins over running a new check.
  const result = initial ?? ran
  useEffect(() => {
    if (!open) { setRan(null); return }
    if (initial) return
    let live = true
    setRan(null)
    void window.api.diagnose.run(destRef.current).then((r) => { if (live) setRan(r) })
    return () => { live = false }
  }, [open, initial, runKey])
  return (
    <Modal open={open} onClose={onClose} title={mode === 'gate' ? 'Before going online' : 'Diagnose'}>
      {/* Same shape as Customize: a 24px row where Customize has its tabs, a
          fixed-height body that scrolls (scrollbar hidden), actions below. */}
      <div data-testid="diagnose-summary" className={`mb-4 flex h-6 items-center gap-2 text-xs font-bold uppercase tracking-[.04em] ${SUMMARY[result?.verdict ?? 'running'].cls}`}>
        {SUMMARY[result?.verdict ?? 'running'].text}
      </div>
      <div data-testid="diagnose-body" className="no-scrollbar -mx-2 h-[380px] overflow-y-auto px-2" aria-busy={!result}>
        {!result ? (
          <div className="flex flex-col gap-3">
            {Object.keys(LABEL).map((k) => <Skeleton key={k} className="h-12 w-full" />)}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {result.steps.map((s) => (
              <div key={s.id} className="flex flex-col gap-3 rounded-sm border border-border bg-surface-2 p-3">
                <div className="flex items-center gap-2">
                  <Icon icon={ICON[s.status].icon} size={16} className={ICON[s.status].cls} />
                  <span className="text-sm font-bold text-text">{LABEL[s.id]}</span>
                </div>
                {s.diagnoses.map((d, i) => (
                  <div key={`${d.code}-${i}`} className="border-t border-border pt-3">
                    <DiagnosisView diagnosis={d} onFix={onFix ? () => { onClose(); onFix() } : undefined} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>Close</Button>
        {mode === 'gate'
          ? <Button type="button" onClick={() => { onClose(); onGoAnyway?.() }} disabled={!result}>Go online anyway</Button>
          : <Button type="button" onClick={() => setRunKey((k) => k + 1)} disabled={!result}>Run again</Button>}
      </div>
    </Modal>
  )
}
