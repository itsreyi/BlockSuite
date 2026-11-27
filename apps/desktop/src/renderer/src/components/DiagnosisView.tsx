import type { JSX } from 'react'
import { Copy } from 'lucide-react'
import { CATALOGUE, TROUBLESHOOTING_URL, fixableInApp, wikiAnchor, type Diagnosis } from '../../../shared/diagnostics'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'

const DISCORD = 'https://discord.gg/8PtwWXnT5w'

export function DiagnosisView({ diagnosis: d, onFix }: { diagnosis: Diagnosis; onFix?: () => void }): JSX.Element {
  const e = CATALOGUE[d.code]
  const bug = d.category === 'bug'
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="font-semibold text-text">{d.player ? `${d.player}: ` : ''}{e.title}</div>
      {bug && <p className="text-error">This looks like a Block Suite bug.</p>}
      <p className="text-muted">{e.explain}</p>
      <ul className="list-disc pl-5 text-text">{e.fix.map((f) => <li key={f}>{f}</li>)}</ul>
      {d.detail && <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-sm border border-border bg-surface-2 p-2 font-mono text-xs text-muted">{d.detail}</pre>}
      <div className="flex flex-wrap items-center gap-3">
        {onFix && fixableInApp(d.code) && <Button size="sm" onClick={onFix}>Fix</Button>}
        <a className="text-primary-text hover:underline" href={`${TROUBLESHOOTING_URL}#${wikiAnchor(d.code)}`} target="_blank" rel="noreferrer">Troubleshooting guide</a>
        {bug && (
          <>
            <Button size="sm" variant="ghost" onClick={() => { void window.api.diagnose.copyReport(d) }}>
              <Icon icon={Copy} size={14} /> Copy report
            </Button>
            <a className="text-primary-text hover:underline" href={DISCORD} target="_blank" rel="noreferrer">Send it on Discord</a>
          </>
        )}
      </div>
    </div>
  )
}
