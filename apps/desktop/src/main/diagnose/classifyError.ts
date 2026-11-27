import { ApiError } from '../api/client'
import { diagnosis, type Diagnosis } from '../../shared/diagnostics'

const NET = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ECONNRESET'])

// Any error thrown while going online → a diagnosis. Velocity startup errors
// prefer the more specific hint the Velocity log gave (e.g. port in use).
export function classifyError(err: unknown, startupHint: Diagnosis | null = null): Diagnosis {
  const message = err instanceof Error ? err.message : String(err)
  if (err instanceof ApiError) {
    if (err.code === 'no_wildcard') return diagnosis('NO_WILDCARD')
    if (err.code === 'banned') return diagnosis('ACCOUNT_BANNED')
    return diagnosis('UNKNOWN', { detail: `${err.status} ${err.code}: ${message}` })
  }
  const code = (err as { code?: unknown } | null)?.code
  if (code === 'JAVA_MISSING') return diagnosis('JAVA_MISSING', { detail: message })
  if (typeof code === 'string' && NET.has(code)) return diagnosis('RELAY_UNREACHABLE', { detail: message })
  // fetch() to the control plane fails as TypeError('fetch failed') with the
  // socket error on `cause`.
  const cause = (err as { cause?: { code?: unknown; message?: unknown } } | null)?.cause
  if (message === 'fetch failed' || (typeof cause?.code === 'string' && NET.has(cause.code))) {
    return diagnosis('CONTROL_PLANE_UNREACHABLE', { detail: typeof cause?.message === 'string' ? cause.message : message })
  }
  if (/^forwarding secret required/.test(message)) return diagnosis('FORWARDING_SECRET_MISSING', { detail: message })
  if (/^capture plugin not available|^required artifact not available/.test(message)) return diagnosis('ARTIFACT_MISSING', { detail: message })
  if (/^sha256 mismatch for artifact/.test(message)) return diagnosis('ARTIFACT_DOWNLOAD_FAILED', { detail: message })
  if (message === 'no destination configured') return diagnosis('DEST_NOT_CONFIGURED')
  if (message === 'invalid destination') return diagnosis('DEST_INVALID')
  if (/no Velocity jar available/.test(message)) return diagnosis('ARTIFACT_MISSING', { detail: message })
  if (/^Velocity did not become ready/.test(message)) return startupHint ?? diagnosis('VELOCITY_READY_TIMEOUT', { detail: message })
  if (/^Velocity exited before ready/.test(message)) return startupHint ?? diagnosis('VELOCITY_CRASH', { detail: message })
  return diagnosis('UNKNOWN', { detail: message })
}
