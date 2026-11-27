import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import type { MeResponse } from '@blocksuite2/contracts'
import type { Session } from '../../../shared/types'
import { Card, CardHeader, CardContent } from '../ui/Card'
import { Button } from '../ui/Button'
import { useTheme } from '../ui/theme'

export function AppSettingsPage({ session }: { session: Session }): JSX.Element {
  const [me, setMe] = useState<MeResponse | null>(null)
  const { theme, setTheme } = useTheme()
  useEffect(() => {
    let ignore = false
    void window.api.me.get().then((m) => { if (!ignore) setMe(m) }).catch(() => { /* ignore */ })
    return () => { ignore = true }
  }, [])
  const host = me?.wildcard ? `${me.wildcard.label}.mineroute.net` : '—'
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>Account</CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            {session.avatarUrl
              ? <img className="h-16 w-16 rounded-lg" src={session.avatarUrl} alt="" />
              : <span className="h-16 w-16 rounded-lg border border-dashed border-secondary" aria-hidden="true" />}
            <div>
              <div className="text-lg font-semibold text-text">{session.username}</div>
              <div className="text-xs text-muted">Discord ID: {session.discordId}</div>
              <div className="text-xs text-muted">{host}</div>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>Appearance</CardHeader>
        <CardContent>
          <div className="flex items-center gap-2" role="group" aria-label="Theme">
            <span className="text-sm text-muted">Theme</span>
            <Button variant={theme === 'dark' ? 'primary' : 'ghost'} size="sm" onClick={() => setTheme('dark')}>Dark</Button>
            <Button variant={theme === 'light' ? 'primary' : 'ghost'} size="sm" onClick={() => setTheme('light')}>Light</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
