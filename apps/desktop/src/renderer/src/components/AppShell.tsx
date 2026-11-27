import { useCallback, useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import type { MeResponse } from '@blocksuite2/contracts'
import type { Session } from '../../../shared/types'
import { Topbar } from './Topbar'
import { TopNav } from './TopNav'
import { AppSettingsPage } from './AppSettingsPage'
import { ReverseProxySection } from './ReverseProxySection'
import { ModInjectorSection } from './ModInjectorSection'
import { WildcardClaim } from './WildcardClaim'
import { LivePlayers } from '../capture/LivePlayers'
import { useCaptureFeed } from '../capture/useCaptureFeed'
import type { FeatureKey } from './features'
import { ToastProvider, useToast } from '../ui/toast'
import { ToastViewport } from './ToastViewport'
import { useReverseProxyToasts } from './useReverseProxyToasts'
import { useDiagnosisToasts } from './useDiagnosisToasts'

export function AppShell({ session, onLogout }: { session: Session; onLogout: () => void | Promise<void> }): JSX.Element {
  return (
    <ToastProvider>
      <ShellBody session={session} onLogout={onLogout} />
      <ToastViewport />
    </ToastProvider>
  )
}

// The Reverse Proxy players/logs. Its own component so the capture feed mounts
// WITH the tab — the history replay then shows the Players skeleton on each entry
// (exactly like the Mod Injector tab), instead of pre-loading in the shell.
function ReverseProxyPlayers(): JSX.Element {
  const feed = useCaptureFeed()
  return <LivePlayers feed={feed} />
}

function ShellBody({ session, onLogout }: { session: Session; onLogout: () => void | Promise<void> }): JSX.Element {
  const [feature, setFeature] = useState<FeatureKey>('reverse-proxy')
  const { toast } = useToast()
  useReverseProxyToasts()
  useDiagnosisToasts()

  // Wildcard gate: until the account has a wildcard, show ONLY the claim card
  // (same full-screen layout as login) — no topbar/nav/app chrome.
  const [me, setMe] = useState<MeResponse | null>(null)
  const [meLoaded, setMeLoaded] = useState(false)
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])
  useEffect(() => {
    void window.api.me.get()
      .then((m) => { if (mounted.current) { setMe(m); setMeLoaded(true) } })
      .catch(() => { if (mounted.current) setMeLoaded(true) })
  }, [])
  const claim = useCallback(async (label: string): Promise<void> => {
    await window.api.wildcard.claim(label)
    const m = await window.api.me.get()
    if (mounted.current) setMe(m)
  }, [])

  const handleLogout = (): void => {
    Promise.resolve(onLogout()).catch(() => toast({ variant: 'error', title: 'Logout failed', body: 'Please try again.' }))
  }

  if (meLoaded && me && !me.wildcard) {
    return <WildcardClaim onClaim={claim} />
  }

  return (
    <div className="theme-anim flex h-full flex-col bg-bg text-text">
      <Topbar
        username={session.username}
        avatarUrl={session.avatarUrl}
        onViewProfile={() => setFeature('profile')}
        onLogout={handleLogout}
      />
      <TopNav active={feature} onSelect={setFeature} />
      <main className="min-h-0 flex-1 overflow-hidden p-6">
        {feature === 'reverse-proxy' && (
          <div className="flex h-full flex-col gap-4">
            <ReverseProxySection />
            <ReverseProxyPlayers />
          </div>
        )}
        {feature === 'mod-injector' && (
          <div className="h-full min-h-0">
            <ModInjectorSection />
          </div>
        )}
        {feature === 'profile' && (
          <div className="h-full overflow-auto">
            <AppSettingsPage session={session} />
          </div>
        )}
      </main>
    </div>
  )
}
