import { describe, it, expect } from 'vitest'
import { createLogParser } from '../../src/main/velocity/logParser'
import type { Diagnosis } from '../../src/shared/diagnostics'

function parse(lines: string[]): Diagnosis[] {
  const out: Diagnosis[] = []
  const p = createLogParser((d) => out.push(d))
  for (const l of lines) p.line(l)
  p.flush()
  return out
}
const P = '[connected player] Steve (/93.41.1.2:51234)'

describe('Velocity log parser', () => {
  it('backend connection refused, with the player', () => {
    const ds = parse([
      `[12:00:01 ERROR]: ${P}: unable to connect to server destination`,
      'io.netty.channel.AbstractChannel$AnnotatedConnectException: Connection refused: /127.0.0.1:25566',
      '\tat sun.nio.ch.Net.pollConnect(Native Method)'
    ])
    expect(ds.map((d) => [d.code, d.player])).toEqual([['CONN_REFUSED', 'Steve']])
  })
  it('backend connection timeout and unknown host', () => {
    expect(parse([`[12:00:01 ERROR]: ${P}: unable to connect to server destination`, 'io.netty.channel.ConnectTimeoutException: connection timed out: /10.0.0.9:25565'])[0]!.code).toBe('CONN_TIMEOUT')
    expect(parse([`[12:00:01 ERROR]: ${P}: unable to connect to server destination`, 'java.net.UnknownHostException: nope.example'])[0]!.code).toBe('DNS_NOT_FOUND')
  })
  it('an unrecognised exception after unable-to-connect is a bug', () => {
    const ds = parse([`[12:00:01 ERROR]: ${P}: unable to connect to server destination`, 'java.lang.IllegalStateException: boom'])
    expect(ds[0]!.code).toBe('UNKNOWN')
    expect(ds[0]!.category).toBe('bug')
  })
  it('disconnected while connecting: classified by the server reason', () => {
    const ds = parse([`[12:00:02 INFO]: ${P}: disconnected while connecting to destination: This server requires you to connect with Velocity.`])
    expect(ds.map((d) => [d.code, d.player, d.detail])).toEqual([['NEEDS_MODERN_FORWARDING', 'Steve', 'This server requires you to connect with Velocity.']])
  })
  it('kicked from server mid-game is informational', () => {
    const ds = parse([`[12:00:03 INFO]: ${P}: kicked from server destination: Server closed`])
    expect(ds.map((d) => [d.code, d.severity])).toEqual([['KICKED_OTHER', 'info']])
  })
  it('bind failure, invalid config and legacy-forwarding close', () => {
    expect(parse(["[12:00:00 ERROR]: Can't bind to 127.0.0.1:25577"])[0]!.code).toBe('LOCAL_PORT_IN_USE')
    expect(parse(['[12:00:00 ERROR]: Your configuration is invalid. Velocity will not start up until the errors are resolved.'])[0]!.code).toBe('VELOCITY_CONFIG_INVALID')
    expect(parse(['[12:00:04 ERROR]: The connection to the remote server was unexpectedly closed.'])[0]!.code).toBe('FORWARDING_UNEXPECTED')
  })
  it('an unexplained ERROR with a stack trace becomes one bug diagnosis', () => {
    const ds = parse([
      '[12:00:05 ERROR]: Exception while handling plugin message something',
      'java.lang.NullPointerException: x',
      '\tat a.b.C.d(C.java:1)',
      'Caused by: java.io.IOException: y',
      '\tat e.f.G.h(G.java:2)'
    ])
    expect(ds).toHaveLength(1)
    expect(ds[0]!.code).toBe('UNKNOWN')
    expect(ds[0]!.detail).toContain('NullPointerException')
  })
  it('ignores ordinary INFO/WARN lines and ANSI colour codes', () => {
    expect(parse(['\u001b[0m[12:00:00 INFO]: Booting up Velocity 3.4.0...', '[12:00:00 WARN]: Player info forwarding is disabled!', '[12:00:01 INFO]: Done (1,23s)!'])).toEqual([])
  })
})
