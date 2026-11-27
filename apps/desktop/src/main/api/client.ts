import type { MeResponse, WildcardDto, ArtifactManifest, ModinjectTokenResponse, ModinjectTokenSummary, CaptureEventDto, ClientSnapshotDto, CommandAction, CommandParams, ModinjectCommandResponse } from '@blocksuite2/contracts'

export interface ModinjectPresencePlayer {
  playerUuid: string
  username: string
  playerIp: string | null
  skin: string | null
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

export interface ApiClient {
  getMe(): Promise<MeResponse>
  claimWildcard(label: string): Promise<WildcardDto>
  getTunnelToken(): Promise<{ tunnelToken: string; expiresAt: string }>
  getIngestToken(): Promise<{ ingestToken: string; expiresAt: string }>
  logout(): Promise<void>
  getArtifactManifest(): Promise<ArtifactManifest>
  downloadArtifact(path: string): Promise<Uint8Array>
  mintModinjectToken(label?: string | null): Promise<ModinjectTokenResponse>
  getModinjectHistory(): Promise<CaptureEventDto[]>
  getModinjectPresence(): Promise<ModinjectPresencePlayer[]>
  getModinjectClient(playerUuid: string): Promise<ClientSnapshotDto | null>
  clearModinject(playerUuid: string | null): Promise<void>
  sendModinjectCommand(playerUuid: string, action: CommandAction, params: CommandParams): Promise<ModinjectCommandResponse>
  listModinjectTokens(): Promise<ModinjectTokenSummary[]>
  revokeModinjectToken(id: string): Promise<void>
}

export function createApiClient(
  baseUrl: string, getToken: () => string | null, fetchImpl: typeof fetch = fetch
): ApiClient {
  async function call(method: string, path: string, body?: unknown): Promise<unknown> {
    // Only set a JSON content-type when an actual body is being sent. A bodiless
    // POST (e.g. getTunnelToken, logout) that still declares application/json
    // makes a real Fastify server reject it with FST_ERR_CTP_EMPTY_JSON_BODY
    // before the route ever runs — a gap the hand-rolled fetch mocks never caught.
    const headers: Record<string, string> = {}
    if (body !== undefined) headers['content-type'] = 'application/json'
    const token = getToken()
    if (token) headers.authorization = `Bearer ${token}`
    const res = await fetchImpl(`${baseUrl}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body)
    })
    if (!res.ok) {
      let code = 'error'; let message = `HTTP ${res.status}`
      try {
        const j = (await res.json()) as { error?: { code?: string; message?: string } }
        if (j.error?.code) code = j.error.code
        if (j.error?.message) message = j.error.message
      } catch { /* non-JSON error body */ }
      throw new ApiError(res.status, code, message)
    }
    if (res.status === 204) return undefined
    return res.json()
  }

  return {
    async getMe() { return (await call('GET', '/me')) as MeResponse },
    async claimWildcard(label) {
      const r = (await call('POST', '/wildcard/claim', { label })) as { wildcard: WildcardDto }
      return r.wildcard
    },
    async getTunnelToken() {
      const r = (await call('POST', '/tunnel/token')) as { tunnel_token: string; expires_at: string }
      return { tunnelToken: r.tunnel_token, expiresAt: r.expires_at }
    },
    async getIngestToken() {
      const r = (await call('POST', '/ingest/token')) as { ingest_token: string; expires_at: string }
      return { ingestToken: r.ingest_token, expiresAt: r.expires_at }
    },
    async logout() { await call('POST', '/auth/logout') },
    async getArtifactManifest() { return (await call('GET', '/artifacts/manifest')) as ArtifactManifest },
    async downloadArtifact(path: string) {
      const headers: Record<string, string> = {}
      const token = getToken()
      if (token) headers.authorization = `Bearer ${token}`
      const res = await fetchImpl(`${baseUrl}${path}`, { method: 'GET', headers })
      if (!res.ok) {
        let code = 'error'; let message = `HTTP ${res.status}`
        try {
          const j = (await res.json()) as { error?: { code?: string; message?: string } }
          if (j.error?.code) code = j.error.code
          if (j.error?.message) message = j.error.message
        } catch { /* non-JSON error body */ }
        throw new ApiError(res.status, code, message)
      }
      return new Uint8Array(await res.arrayBuffer())
    },
    async mintModinjectToken(label?: string | null) {
      return (await call('POST', '/modinject/token', { label: label ?? null })) as ModinjectTokenResponse
    },
    async getModinjectHistory() {
      const r = (await call('GET', '/modinject/history')) as { events: CaptureEventDto[] }
      return r.events
    },
    async getModinjectPresence() {
      const r = (await call('GET', '/modinject/presence')) as { players: ModinjectPresencePlayer[] }
      return r.players
    },
    async getModinjectClient(playerUuid: string) {
      return (await call('GET', `/modinject/client/${encodeURIComponent(playerUuid)}`)) as ClientSnapshotDto | null
    },
    async clearModinject(playerUuid: string | null) {
      await call('POST', '/modinject/clear', { playerUuid })
    },
    async sendModinjectCommand(playerUuid: string, action: CommandAction, params: CommandParams) {
      return (await call('POST', '/modinject/command', { playerUuid, action, params })) as ModinjectCommandResponse
    },
    async listModinjectTokens() {
      return (await call('GET', '/modinject/tokens')) as ModinjectTokenSummary[]
    },
    async revokeModinjectToken(id: string) {
      await call('POST', `/modinject/tokens/${encodeURIComponent(id)}/revoke`)
    }
  }
}
