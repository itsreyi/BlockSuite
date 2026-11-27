import type { UserDto } from '@blocksuite2/contracts'
import type { Session } from '../../shared/types'
import type { DesktopConfig } from '../config'
import { runOAuthLogin } from './oauth'
import type { ApiClient } from '../api/client'

export interface StoredSession { token: string; user: UserDto }
export interface SessionStore {
  save(s: StoredSession): Promise<void>
  load(): Promise<StoredSession | null>
  clear(): Promise<void>
}

function toSession(user: UserDto): Session {
  return { discordId: user.discordId, username: user.username, avatarUrl: user.avatarUrl ?? '' }
}

export function createAuthService(deps: {
  config: DesktopConfig
  openBrowser: (url: string) => void
  sessionStore: SessionStore
  // The single ApiClient the app builds for the control plane (see
  // src/main/index.ts) -- used here only for the logout call, so this service
  // no longer builds a second instance of its own over the same base URL.
  api: ApiClient
  // Still injectable on its own: this drives the OAuth loopback+exchange
  // fetch in runOAuthLogin(), which is unrelated to the ApiClient above.
  fetchImpl?: typeof fetch
}) {
  let current: StoredSession | null = null
  const fetchImpl = deps.fetchImpl ?? fetch

  return {
    async login(): Promise<Session> {
      const { sessionToken, user } = await runOAuthLogin({
        controlPlaneUrl: deps.config.controlPlaneUrl, openBrowser: deps.openBrowser, fetchImpl
      })
      current = { token: sessionToken, user }
      await deps.sessionStore.save(current)
      return toSession(user)
    },
    async logout(): Promise<void> {
      try { await deps.api.logout() } catch { /* best effort */ }
      current = null
      await deps.sessionStore.clear()
    },
    // Local-only session clear, no network call: used when the control plane has
    // already told us (via a 401) that this session's token is dead. Calling the
    // ordinary logout() there would just spend a bearer token the server already
    // rejected on another guaranteed-401 request.
    async invalidate(): Promise<void> {
      current = null
      await deps.sessionStore.clear()
    },
    async getSession(): Promise<Session | null> {
      if (!current) current = await deps.sessionStore.load()
      return current ? toSession(current.user) : null
    },
    token(): string | null { return current?.token ?? null }
  }
}
