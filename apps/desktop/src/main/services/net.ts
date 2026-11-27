import { net } from 'electron'

const PROBE_TIMEOUT_MS = 5000

// The boot gate blocks the whole app on this, so it must probe the control
// plane the client is actually configured against — hitting a fixed
// production hostname made the app unusable against a local stack (and would
// keep reporting "connected" against a stale deployment).
export async function checkConnectivity(controlPlaneUrl: string): Promise<boolean> {
  return new Promise((resolve) => {
    const request = net.request({ method: 'GET', url: `${controlPlaneUrl}/health` })
    let settled = false
    const done = (ok: boolean): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { request.abort() } catch { /* noop */ }
      resolve(ok)
    }
    const timer = setTimeout(() => done(false), PROBE_TIMEOUT_MS)
    request.on('response', (res) => done(res.statusCode >= 200 && res.statusCode < 400))
    request.on('error', () => done(false))
    request.end()
  })
}
