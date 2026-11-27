import { net } from 'electron'

// Resolves a premium player's skin PNG URL by UUID via Mojang's session server.
// Used as a fallback when a captured event carries no usable skin (Mod Injector
// players at the main menu / with a null client SkinTextures). Never throws —
// resolves null on any failure/timeout.
//
// Mojang rate-limits this endpoint (~1 req/min per profile), so:
//  - concurrent lookups for the same uuid share ONE in-flight request;
//  - successes and definitive "no skin" answers (204/404) are cached for the
//    process lifetime;
//  - transient failures (429, timeout, network/parse error) are cached as null
//    for a short TTL so remounts don't hammer Mojang, then retried.
export const NEGATIVE_TTL_MS = 60_000

const cache = new Map<string, string | null>()
const negative = new Map<string, number>() // id -> expiry (epoch ms)
const inflight = new Map<string, Promise<string | null>>()
const HEX32 = /^[0-9a-f]{32}$/

export function resolveSkinUrl(uuid: string): Promise<string | null> {
  const id = typeof uuid === 'string' ? uuid.replace(/-/g, '').toLowerCase() : ''
  if (!HEX32.test(id)) return Promise.resolve(null)
  if (cache.has(id)) return Promise.resolve(cache.get(id) ?? null)
  const until = negative.get(id)
  if (until !== undefined) {
    if (Date.now() < until) return Promise.resolve(null)
    negative.delete(id)
  }
  const running = inflight.get(id)
  if (running) return running
  const p = lookup(id).finally(() => { inflight.delete(id) })
  inflight.set(id, p)
  return p
}

function lookup(id: string): Promise<string | null> {
  return new Promise((resolve) => {
    let body = ''
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    // definitive: cache permanently; otherwise (null only) cache for NEGATIVE_TTL_MS.
    const done = (v: string | null, definitive = v !== null): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      if (definitive) cache.set(id, v)
      else negative.set(id, Date.now() + NEGATIVE_TTL_MS)
      resolve(v)
    }
    try {
      const req = net.request(`https://sessionserver.mojang.com/session/minecraft/profile/${id}`)
      timer = setTimeout(() => { try { req.abort() } catch { /* noop */ } done(null) }, 5000)
      req.on('response', (res) => {
        if (res.statusCode !== 200) {
          res.on('data', () => undefined)
          done(null, res.statusCode === 204 || res.statusCode === 404)
          return
        }
        res.on('data', (c: Buffer) => { body += c.toString('utf8') })
        res.on('end', () => {
          try {
            const j = JSON.parse(body) as { properties?: { name?: unknown; value?: unknown }[] }
            const prop = j.properties?.find((p) => p?.name === 'textures')
            if (!prop || typeof prop.value !== 'string') { done(null); return }
            const t = JSON.parse(Buffer.from(prop.value, 'base64').toString('utf8')) as {
              textures?: { SKIN?: { url?: unknown } }
            }
            const url = t.textures?.SKIN?.url
            done(typeof url === 'string' && /^https?:\/\//.test(url) ? url : null)
          } catch { done(null) }
        })
        res.on('error', () => done(null))
      })
      req.on('error', () => done(null))
      req.end()
    } catch { done(null) }
  })
}
