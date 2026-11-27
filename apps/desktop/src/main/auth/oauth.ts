import { createServer } from 'node:http'
import { AddressInfo } from 'node:net'
import { isApiErrorBody, type UserDto } from '@blocksuite2/contracts'
import { computeChallenge, randomVerifier } from './pkce'

export interface OAuthLoginResult {
  sessionToken: string
  user: UserDto
}

// Bounds the /auth/exchange request itself: without this, a control plane
// that accepts the connection but never responds would hang the login
// indefinitely even though the overall 120s login timeout below is unref'd
// and mainly a leak guard, not a UX bound.
const EXCHANGE_TIMEOUT_MS = 15000

export function runOAuthLogin(opts: {
  controlPlaneUrl: string
  openBrowser: (url: string) => void
  fetchImpl?: typeof fetch
}): Promise<OAuthLoginResult> {
  const fetchImpl = opts.fetchImpl ?? fetch
  const verifier = randomVerifier()
  const challenge = computeChallenge(verifier)

  return new Promise<OAuthLoginResult>((resolve, reject) => {
    // Cleared on both settle paths (resolve and reject) below so a successful
    // or failed login doesn't leave this handle live -- it was only unref'd
    // before, which is harmless in production but still a dangling timer.
    const loginTimer = setTimeout(() => { server.close(); doReject(new Error('oauth login timed out')) }, 120000)
    loginTimer.unref()
    const doResolve = (v: OAuthLoginResult): void => { clearTimeout(loginTimer); resolve(v) }
    const doReject = (e: Error): void => { clearTimeout(loginTimer); reject(e) }

    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (url.pathname !== '/callback') { res.statusCode = 404; res.end(); return }
      const exchangeCode = url.searchParams.get('exchange')
      res.setHeader('content-type', 'text/html')
      res.end('<html><body>Login complete. You can close this window.</body></html>')
      server.close()
      if (!exchangeCode) { doReject(new Error('missing exchange code')); return }
      void (async () => {
        const abortController = new AbortController()
        const abortTimer = setTimeout(() => abortController.abort(), EXCHANGE_TIMEOUT_MS)
        try {
          const exRes = await fetchImpl(`${opts.controlPlaneUrl}/auth/exchange`, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ exchange_code: exchangeCode, verifier }),
            signal: abortController.signal
          })
          if (!exRes.ok) {
            // Include the control plane's {error:{code,message}} body when present so a
            // failed login is debuggable, instead of discarding it behind a bare status code.
            let detail = `${exRes.status}`
            try {
              const errBody: unknown = await exRes.json()
              if (isApiErrorBody(errBody)) detail = `${exRes.status} ${errBody.error.code}: ${errBody.error.message}`
            } catch { /* non-JSON error body */ }
            doReject(new Error(`exchange failed: ${detail}`))
            return
          }
          const body = (await exRes.json()) as { session_token: string; user: UserDto }
          doResolve({ sessionToken: body.session_token, user: body.user })
        } catch (err) { doReject(err instanceof Error ? err : new Error(String(err))) }
        finally { clearTimeout(abortTimer) }
      })()
    })
    server.on('error', doReject)
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port
      const redirect = `http://127.0.0.1:${port}/callback`
      const start = new URL(`${opts.controlPlaneUrl}/auth/discord/start`)
      start.searchParams.set('redirect', redirect)
      start.searchParams.set('challenge', challenge)
      opts.openBrowser(start.toString())
    })
  })
}
