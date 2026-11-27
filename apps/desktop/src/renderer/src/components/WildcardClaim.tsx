import type { JSX } from 'react'
import { useState } from 'react'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Card } from '../ui/Card'

const LABEL_RE = /^[a-z0-9-]{3,32}$/

// Same full-screen centered-card layout as the login screen: nothing but the
// card. Shown as a gate before the app shell when the user has no wildcard yet.
export function WildcardClaim({ onClaim }: { onClaim: (label: string) => Promise<void> }): JSX.Element {
  const [label, setLabel] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    setError(null)
    if (!LABEL_RE.test(label)) { setError('Use 3-32 lowercase letters, digits, or hyphens.'); return }
    setPending(true)
    try { await onClaim(label) }
    catch (err) { setError(err instanceof Error ? err.message : 'Claim failed.') }
    finally { setPending(false) }
  }
  return (
    <div className="flex h-full flex-col items-center justify-center bg-bg text-text">
      <Card className="flex w-full max-w-sm flex-col items-center gap-6 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Block Suite</h1>
        <form className="flex w-full flex-col items-center gap-3" onSubmit={submit}>
          <div className="flex w-full items-center gap-2">
            <Input id="wildcard-label" aria-label="wildcard" className="flex-1" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="your-name" disabled={pending} />
            <span className="shrink-0 text-muted">.mineroute.net</span>
          </div>
          <Button type="submit" className="w-full" disabled={pending}>{pending ? 'Claiming…' : 'Claim'}</Button>
          {error && <p role="alert" className="text-xs text-error">{error}</p>}
        </form>
      </Card>
    </div>
  )
}
