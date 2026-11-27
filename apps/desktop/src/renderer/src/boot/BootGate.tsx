import type { JSX } from 'react'
import { useEffect, useReducer, useState, useCallback } from 'react'
import { bootReducer, initialState } from './bootMachine'
import type { Session } from '../../../shared/types'
import { LoginScreen } from '../screens/LoginScreen'
import { AppShell } from '../components/AppShell'
import { Button } from '../ui/Button'

export function BootGate(): JSX.Element {
  const [state, dispatch] = useReducer(bootReducer, initialState)
  const [session, setSession] = useState<Session | null>(null)
  const [updating, setUpdating] = useState(false)
  const [progress, setProgress] = useState(0)
  // The 'error' state is shared by the connectivity gate and the artifact
  // 'preparing' phase, so carry the actual cause instead of always blaming the
  // connection.
  const [errorMsg, setErrorMsg] = useState('No connection to the server.')

  const runGate = useCallback(async (): Promise<void> => {
    try {
      const online = await window.api.net.checkConnectivity()
      if (!online) { setErrorMsg('No connection to the server.'); dispatch({ type: 'CONNECTIVITY_FAIL' }); return }
      dispatch({ type: 'CONNECTIVITY_OK' })

      // updates.check() resolves ONLY when the boot should proceed: no update, or
      // an error / failed download that must not block. A newer version signals
      // 'updates:updating' (→ the updating screen) and, on a successful download,
      // relaunches the app before this ever resolves. So awaiting it here both
      // shows progress and can never strand the gate.
      try {
        await window.api.updates.check()
      } catch (err) {
        console.error('updates.check failed, proceeding without update', err)
      }
      dispatch({ type: 'UPDATE_NONE' })

      const existing = await window.api.auth.getSession()
      if (existing) { setSession(existing); dispatch({ type: 'HAS_SESSION' }) }
      else { dispatch({ type: 'NO_SESSION' }) }
    } catch (err) {
      console.error('boot gate sequence failed', err)
      setErrorMsg(err instanceof Error && err.message ? err.message : 'No connection to the server.')
      dispatch({ type: 'CONNECTIVITY_FAIL' })
    }
  }, [])

  useEffect(() => { void runGate() }, [runGate])

  useEffect(() => window.api.updates.onUpdating(() => setUpdating(true)), [])
  useEffect(() => window.api.updates.onProgress((p) => setProgress(p)), [])

  useEffect(() => {
    if (state !== 'ready') return
    void window.api.capture.start()
  }, [state])

  useEffect(() => {
    if (state !== 'preparing') return
    let ignore = false
    void window.api.artifacts.ensure()
      .then(() => { if (!ignore) dispatch({ type: 'ARTIFACTS_OK' }) })
      .catch((err) => {
        console.error('artifact ensure failed', err)
        if (ignore) return
        setErrorMsg(err instanceof Error && err.message ? err.message : 'Preparing the proxy failed.')
        dispatch({ type: 'ARTIFACTS_FAIL' })
      })
    return () => { ignore = true }
  }, [state])

  const handleLogin = useCallback(async (): Promise<void> => {
    const s = await window.api.auth.login()
    setSession(s)
    dispatch({ type: 'LOGIN_OK' })
  }, [])

  const returnToLogin = useCallback((): void => {
    setSession(null)
    window.location.reload()
  }, [])

  const handleLogout = useCallback(async (): Promise<void> => {
    void window.api.capture.stop()
    await window.api.auth.logout()
    returnToLogin()
  }, [returnToLogin])

  // The main process pushes this when a control-plane 401 invalidates the
  // session (see ipc/index.ts guardApiErrors) — treated exactly like a
  // logout: the session is already cleared and the tunnel already offline
  // on the main side, so the renderer just returns to the login screen.
  useEffect(() => window.api.auth.onInvalidated(() => {
    void window.api.capture.stop()
    returnToLogin()
  }), [returnToLogin])

  if (state === 'updating' && updating) {
    // A newer version is downloading; the app relaunches itself when done, so no
    // Quit button — just show progress.
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg text-text">
        <p>Updating BlockSuite… {progress}%</p>
      </div>
    )
  }
  if (state === 'connecting' || state === 'updating') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg text-text">
        <p>Starting…</p>
      </div>
    )
  }
  if (state === 'error') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg text-text">
        <p>{errorMsg}</p>
        <Button onClick={() => { dispatch({ type: 'RETRY' }); void runGate() }}>Retry</Button>
      </div>
    )
  }
  if (state === 'login') {
    return <LoginScreen onLogin={handleLogin} />
  }
  if (state === 'preparing') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg text-text">
        <p>Preparing…</p>
      </div>
    )
  }
  if (state === 'ready' && session) {
    return <AppShell session={session} onLogout={handleLogout} />
  }
  // Defensive fallback: 'ready' with no session should not happen, but
  // avoid an unsafe non-null assertion — treat it as still booting.
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg text-text">
      <p>Starting…</p>
    </div>
  )
}
