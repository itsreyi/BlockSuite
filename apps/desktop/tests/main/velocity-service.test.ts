import { describe, it, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { createVelocityService, type Spawner } from '../../src/main/velocity/velocityService'

class FakeProc extends EventEmitter {
  stdout = new EventEmitter()
  killed: string[] = []
  kill(sig = 'SIGTERM'): void { this.killed.push(sig) }
  say(line: string): void { this.stdout.emit('data', Buffer.from(line)) }
}

function make(readyTimeoutMs = 1000): { svc: ReturnType<typeof createVelocityService>; proc: FakeProc } {
  const proc = new FakeProc()
  const spawn: Spawner = () => proc as unknown as ReturnType<Spawner>
  const svc = createVelocityService({
    spawn, javaBin: 'java', resolveJar: () => '/x.jar', cwd: '/tmp', readyTimeoutMs
  })
  return { svc, proc }
}

describe('velocityService', () => {
  it('resolves start() when the ready line appears', async () => {
    const { svc, proc } = make()
    const started = svc.start()
    proc.say('[info] Done (3.2s)! For help, type "help"\n')
    await expect(started).resolves.toBeUndefined()
    expect(svc.running()).toBe(true)
  })

  it('resolves start() with a locale-formatted (comma) elapsed time', async () => {
    const { svc, proc } = make()
    const started = svc.start()
    proc.say('[main/INFO] Done (0,8s)!\n')
    await expect(started).resolves.toBeUndefined()
    expect(svc.running()).toBe(true)
  })

  it('rejects start() if the process exits before ready', async () => {
    const { svc, proc } = make()
    const started = svc.start()
    proc.emit('exit', 1)
    await expect(started).rejects.toThrow(/exited before ready/)
    expect(svc.running()).toBe(false)
  })

  it('rejects start() on ready timeout', async () => {
    vi.useFakeTimers()
    const { svc } = make(500)
    const started = svc.start()
    const assertion = expect(started).rejects.toThrow(/did not become ready/)
    await vi.advanceTimersByTimeAsync(600)
    await assertion
    vi.useRealTimers()
  })

  it('stop() kills gracefully then resolves on exit', async () => {
    const { svc, proc } = make()
    const started = svc.start()
    proc.say('Done (1s)!')
    await started
    const stopped = svc.stop()
    expect(proc.killed).toContain('SIGTERM')
    proc.emit('exit', 0)
    await expect(stopped).resolves.toBeUndefined()
    expect(svc.running()).toBe(false)
  })

  it('stop() during a pending start() still kills the process', async () => {
    const { svc, proc } = make()
    const started = svc.start()
    started.catch(() => { /* expected: stopped before ready */ })
    const stopped = svc.stop()
    expect(proc.killed).toContain('SIGTERM')
    proc.emit('exit', 143)
    await expect(stopped).resolves.toBeUndefined()
    expect(svc.running()).toBe(false)
  })

  it('does not spawn twice when start() is called again before ready', () => {
    const proc = new FakeProc()
    let spawnCount = 0
    const spawn: Spawner = () => { spawnCount++; return proc as unknown as ReturnType<Spawner> }
    const svc = createVelocityService({ spawn, javaBin: 'java', resolveJar: () => '/x.jar', cwd: '/tmp' })
    void svc.start().catch(() => {})
    void svc.start().catch(() => {})
    expect(spawnCount).toBe(1)
  })

  it('rejects start() when no jar is available', async () => {
    const proc = new FakeProc()
    const spawn: Spawner = () => proc as unknown as ReturnType<Spawner>
    const svc = createVelocityService({ spawn, javaBin: 'java', resolveJar: () => null, cwd: '/tmp' })
    await expect(svc.start()).rejects.toThrow(/no Velocity jar/i)
  })

  it('a late ready line after exit does not mark the service running', async () => {
    const { svc, proc } = make()
    const started = svc.start()
    proc.emit('exit', 1)
    await expect(started).rejects.toThrow(/exited before ready/)
    proc.say('Done (1s)!')
    expect(svc.running()).toBe(false)
  })

  it('stop() force-kills with SIGKILL after the grace period', async () => {
    vi.useFakeTimers()
    const { svc, proc } = make()
    const started = svc.start()
    proc.say('Done (1s)!')
    await started
    const stopped = svc.stop()
    expect(proc.killed).toContain('SIGTERM')
    await vi.advanceTimersByTimeAsync(10_001)
    expect(proc.killed).toContain('SIGKILL')
    proc.emit('exit', 137)
    await expect(stopped).resolves.toBeUndefined()
    vi.useRealTimers()
  })
})

describe('velocityService lines and spawn errors', () => {
  it('splits stdout chunks into whole lines, even across chunk boundaries', () => {
    const { svc, proc } = make()
    const lines: string[] = []
    svc.onLine((l) => lines.push(l))
    void svc.start()
    proc.say('[12:00:01 INFO]: Steve: disconn')
    proc.say('ected while connecting\r\n[12:00:02 INFO]: Done (1,0s)!\n')
    expect(lines).toEqual(['[12:00:01 INFO]: Steve: disconnected while connecting', '[12:00:02 INFO]: Done (1,0s)!'])
    expect(svc.tail()).toEqual(lines)
  })

  it('keeps only the last 200 lines', () => {
    const { svc, proc } = make()
    void svc.start()
    proc.say(Array.from({ length: 250 }, (_, i) => `line ${i}`).join('\n') + '\n')
    expect(svc.tail()).toHaveLength(200)
    expect(svc.tail()[0]).toBe('line 50')
  })

  it('rejects start with code JAVA_MISSING when java cannot be spawned', async () => {
    const { svc, proc } = make()
    const p = svc.start()
    proc.emit('error', Object.assign(new Error('spawn nope ENOENT'), { code: 'ENOENT' }))
    await expect(p).rejects.toMatchObject({ code: 'JAVA_MISSING' })
    expect(svc.running()).toBe(false)
  })
})

describe('velocityService chunk boundaries (review fixes)', () => {
  it('detects ready when "Done (" is split across two chunks', async () => {
    const { svc, proc } = make()
    const started = svc.start()
    proc.say('[12:00:00 INFO]: Do')
    proc.say('ne (1,2s)!\n')
    await expect(started).resolves.toBeUndefined()
  })
  it('keeps a multibyte UTF-8 character split across chunks intact', () => {
    const { svc, proc } = make()
    const lines: string[] = []
    svc.onLine((l) => lines.push(l))
    void svc.start()
    const bytes = Buffer.from('kick: c\u00e9 \n', 'utf8')
    const cut = bytes.indexOf(0xc3) + 1
    proc.stdout.emit('data', bytes.subarray(0, cut))
    proc.stdout.emit('data', bytes.subarray(cut))
    expect(lines).toEqual(['kick: c\u00e9 '])
  })
})
