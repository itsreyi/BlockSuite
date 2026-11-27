import type { JSX } from 'react'
import { useState } from 'react'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { DiscordIcon } from '../ui/DiscordIcon'

export function LoginScreen({ onLogin }: { onLogin: () => Promise<void> }): JSX.Element {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleClick(): Promise<void> {
    setPending(true)
    setError(null)
    try {
      await onLogin()
    } catch {
      setError('Login failed. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex h-full flex-col items-center justify-center bg-bg text-text">
      <Card className="flex w-full max-w-sm flex-col items-center gap-6 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Block Suite</h1>
        <Button disabled={pending} onClick={handleClick}>
          <span className="inline-flex items-center gap-2">
            <DiscordIcon size={18} />
            {pending ? 'Signing in…' : 'login'}
          </span>
        </Button>
        {error && <p role="alert" className="text-error">{error}</p>}
      </Card>
    </div>
  )
}
