import { describe, it, expect, beforeEach, vi } from 'vitest'

const store = new Map<string, string>()
let encryptionAvailable = true
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => encryptionAvailable,
    // base64, not a prefix: a double that leaves the plaintext readable
    // would let the "encrypts at rest" assertion below pass even if
    // saveStored wrote raw JSON, which is exactly what it must catch.
    encryptString: (s: string) => Buffer.from(Buffer.from(s, 'utf8').toString('base64'), 'utf8'),
    decryptString: (b: Buffer) => Buffer.from(b.toString('utf8'), 'base64').toString('utf8')
  },
  app: { getPath: () => '.', getVersion: () => '0.1.0' }
}))
vi.mock('fs', () => {
  const fsMock = {
    existsSync: (k: string) => store.has(k),
    readFileSync: (k: string) => Buffer.from(store.get(k)!),
    writeFileSync: (k: string, v: Buffer) => { store.set(k, v.toString()) },
    rmSync: (k: string) => { store.delete(k) }
  }
  return { ...fsMock, default: fsMock }
})

import { saveStored, loadStored, clearStored } from '../../src/main/services/session'

const session = {
  token: 'sess_abc123',
  user: { id: 'u1', discordId: '42', username: 'ada', avatarUrl: null }
}

describe('stored session', () => {
  beforeEach(() => { store.clear(); encryptionAvailable = true })

  it('no session initially', async () => {
    expect(await loadStored()).toBeNull()
  })

  it('round-trips the session token and user', async () => {
    await saveStored(session)
    expect(await loadStored()).toEqual(session)
  })

  it('encrypts at rest when a keyring is available', async () => {
    await saveStored(session)
    // The bearer token must not be readable in the file. This is the whole
    // point of routing the write through safeStorage, and it is what the
    // plaintext fallback below deliberately gives up.
    const [written] = [...store.values()]
    expect(written).not.toContain(session.token)
    expect(written).not.toContain('discordId')
  })

  it('still round-trips with no keyring, storing plaintext', async () => {
    // Recorded, not endorsed: docs/desktop-deferred-minors.md item 2. A Linux
    // box without a keyring keeps working, at the cost of a token on disk in
    // the clear. If that is ever changed to refuse instead, this test is the
    // one that should fail and force the decision to be revisited.
    encryptionAvailable = false
    await saveStored(session)
    expect([...store.values()][0]).toContain(session.token)
    expect(await loadStored()).toEqual(session)
  })

  it('returns null rather than throwing on a corrupt file', async () => {
    await saveStored(session)
    const key = [...store.keys()][0]
    store.set(key, 'not json at all')
    expect(await loadStored()).toBeNull()
  })

  it('clearStored removes the session', async () => {
    await saveStored(session)
    await clearStored()
    expect(await loadStored()).toBeNull()
  })
})
