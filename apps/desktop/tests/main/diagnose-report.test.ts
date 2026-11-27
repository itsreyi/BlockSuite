import { describe, it, expect } from 'vitest'
import { buildReport } from '../../src/main/diagnose/report'
import { diagnosis } from '../../src/shared/diagnostics'

const base = {
  appVersion: '0.1.0', platform: 'win32', arch: 'x64', osRelease: '10.0.19045',
  config: { destinationHost: '127.0.0.1', destinationPort: 25565, forwardingMode: 'modern' as const, forwardingSecret: 'S3CRET-VALUE', whitelist: ['alice', 'bob'] },
  diagnosis: diagnosis('UNKNOWN', { detail: 'boom', at: '2026-10-08T10:00:00.000Z' }),
  appLog: ['[info] Reverse proxy: error, boom', 'Authorization: Bearer eyJhbGciOi.abc.def'],
  components: { velocity: '3.4.0', plugin: '0.1.3', java: 'openjdk 21.0.4' },
  velocityLog: ['[12:00:01 INFO]: [connected player] Steve (/93.41.1.2:51234) has connected']
}

describe('buildReport', () => {
  const r = buildReport(base)
  it('contains versions, the diagnosis and both logs', () => {
    expect(r).toContain('Block Suite 0.1.0')
    expect(r).toContain('win32 x64')
    expect(r).toContain('UNKNOWN')
    expect(r).toContain('boom')
    expect(r).toContain('has connected')
  })
  it('never contains the forwarding secret, bearer tokens or player IPs', () => {
    expect(r).not.toContain('S3CRET-VALUE')
    expect(r).not.toContain('eyJhbGciOi')
    expect(r).not.toContain('93.41.1.2')
  })
  it('keeps the destination address (needed to debug) but only the whitelist size', () => {
    expect(r).toContain('127.0.0.1:25565')
    expect(r).not.toContain('alice')
    expect(r).toContain('whitelist: off (2 names)')
    expect(r.match(/whitelist/g)).toHaveLength(1)
  })
})

describe('buildReport IPv6 redaction', () => {
  it('redacts bracketed, compressed and expanded IPv6 player addresses', () => {
    const r = buildReport({ ...base, velocityLog: [
      '[12:00:01 INFO]: [connected player] Steve (/[2001:db8::1]:5555) has connected',
      '[12:00:02 INFO]: [initial connection] /2001:0db8:85a3:0000:0000:8a2e:0370:7334:4444 lost',
      '[12:00:03 INFO]: from fe80::1%eth0'
    ] })
    expect(r).not.toContain('2001:db8::1')
    expect(r).not.toContain('2001:0db8:85a3')
    expect(r).not.toContain('fe80::1')
    expect(r).toContain('[12:00:01 INFO]')
  })
})

describe('buildReport components', () => {
  it('lists component versions', () => {
    const r = buildReport(base)
    expect(r).toContain('velocity 3.4.0')
    expect(r).toContain('plugin 0.1.3')
    expect(r).toContain('java openjdk 21.0.4')
  })
})
