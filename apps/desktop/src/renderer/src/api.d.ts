import type { Api } from '../../preload'
// Re-exported so any renderer module can pull these off the same path as the
// window.api types they describe (../../shared/reverseProxy), rather than
// reaching past this file into the preload internals.
export type { ReverseProxyConfig, ReverseProxyStatus } from '../../shared/reverseProxy'

declare global {
  interface Window { api: Api }
}
export {}
