import { net } from 'electron'
import type { GeoLocation } from '../../shared/geo'

// On-demand IP geolocation via ip-api.com (free, no key). Results are cached per
// IP for the process lifetime; private/loopback addresses resolve to null without
// a network call. Never throws — resolves null on any failure/timeout.
const cache = new Map<string, GeoLocation | null>()
const PRIVATE = /^(10\.|127\.|0\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fc|fd|fe80)/i

export function geolocateIp(ip: string): Promise<GeoLocation | null> {
  if (cache.has(ip)) return Promise.resolve(cache.get(ip) ?? null)
  if (!ip || PRIVATE.test(ip)) { cache.set(ip, null); return Promise.resolve(null) }
  return new Promise((resolve) => {
    let body = ''
    let settled = false
    const done = (v: GeoLocation | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      cache.set(ip, v)
      resolve(v)
    }
    const req = net.request(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,zip,lat,lon,timezone,isp,org,as`)
    const timer = setTimeout(() => { try { req.abort() } catch { /* noop */ } done(null) }, 5000)
    req.on('response', (res) => {
      res.on('data', (c: Buffer) => { body += c.toString('utf8') })
      res.on('end', () => {
        try {
          const j = JSON.parse(body) as Record<string, unknown>
          if (j.status !== 'success') { done(null); return }
          const s = (v: unknown): string => (typeof v === 'string' ? v : '')
          done({
            country: s(j.country),
            region: s(j.regionName),
            city: s(j.city),
            zip: s(j.zip),
            lat: typeof j.lat === 'number' ? j.lat : null,
            lon: typeof j.lon === 'number' ? j.lon : null,
            timezone: s(j.timezone),
            isp: s(j.isp),
            org: s(j.org),
            as: s(j.as)
          })
        } catch { done(null) }
      })
      res.on('error', () => done(null))
    })
    req.on('error', () => done(null))
    req.end()
  })
}
