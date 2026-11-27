import { useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import { ChevronDown, LogOut, Settings } from 'lucide-react'
import { Icon } from '../ui/Icon'
import { cn } from '../ui/utils'

export function ProfileMenu({ username, avatarUrl, onViewProfile, onLogout }: {
  username: string
  avatarUrl: string
  onViewProfile: () => void
  onLogout: () => void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(false) }
    const onClick = (e: MouseEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick) }
  }, [open])

  const item = 'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-text hover:bg-surface-2 focus-ring'
  const pick = (fn: () => void) => (): void => { setOpen(false); fn() }

  return (
    <div className="relative" ref={ref}>
      <button
        aria-label="Account menu"
        onClick={() => setOpen((v) => !v)}
        className="focus-ring flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-base font-semibold text-text hover:bg-surface"
      >
        {avatarUrl
          ? <img src={avatarUrl} alt="" className="h-8 w-8 rounded-md" />
          : <span aria-hidden className="grid h-8 w-8 place-items-center rounded-md bg-surface text-[8px] text-muted">img</span>}
        {username}
        <Icon icon={ChevronDown} size={18} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+6px)] w-56 rounded-lg border border-border bg-surface p-1 shadow-2xl">
          <button role="menuitem" className={item} onClick={pick(onViewProfile)}><Icon icon={Settings} size={16} /> App Settings</button>
          <hr className="my-1 border-border" />
          <button role="menuitem" className={cn(item, 'text-error')} onClick={pick(onLogout)}><Icon icon={LogOut} size={16} /> Logout</button>
        </div>
      )}
    </div>
  )
}
