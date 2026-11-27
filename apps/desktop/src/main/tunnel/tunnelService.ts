import type { TunnelStatus } from '@blocksuite2/contracts'
import type { createTunnelClient } from './client'

// The tunnel client is built with `getToken: () => api.getTunnelToken()` in
// index.ts, so a fresh token is fetched on every goOnline and this service
// needs no token argument (nor an `api` dependency of its own).
export function createTunnelService(deps: {
  tunnel: ReturnType<typeof createTunnelClient>
}) {
  return {
    async goOnline(): Promise<void> { await deps.tunnel.goOnline() },
    async goOffline(): Promise<void> { await deps.tunnel.goOffline() },
    status(): TunnelStatus { return deps.tunnel.status() },
    onStatus(cb: (s: TunnelStatus) => void): () => void { return deps.tunnel.onStatus(cb) }
  }
}
