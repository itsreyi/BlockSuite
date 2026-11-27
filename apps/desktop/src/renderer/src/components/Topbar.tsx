import type { JSX } from 'react'
import { ProfileMenu } from './ProfileMenu'
import logoUrl from '../assets/logo.png'

export function Topbar({ username, avatarUrl, onViewProfile, onLogout }: {
  username: string
  avatarUrl: string
  onViewProfile: () => void
  onLogout: () => void
}): JSX.Element {
  return (
    <header className="theme-anim flex items-center gap-3 border-b border-border bg-surface px-6 py-3">
      <div className="flex items-center gap-3 text-xl font-bold text-text">
        <img src={logoUrl} alt="" className="h-9 w-9 rounded-md" />
        BlockSuite
      </div>
      <div className="flex-1" />
      <ProfileMenu username={username} avatarUrl={avatarUrl} onViewProfile={onViewProfile} onLogout={onLogout} />
    </header>
  )
}
