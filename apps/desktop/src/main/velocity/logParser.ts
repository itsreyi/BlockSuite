// Turns Velocity console lines into diagnoses. Templates verified against
// velocity-3.4.0-566.jar (see the plan's Global Constraints).
import { diagnosis, type Diagnosis, type DiagnosisCode } from '../../shared/diagnostics'
import { classifyKick, kickText } from '../diagnose/classifyKick'

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g
const HEAD = /^\[\d{2}:\d{2}:\d{2} (INFO|WARN|ERROR|DEBUG|TRACE)\](?: \[[^\]]+\])?: (.*)$/
const PLAYER = /^\[connected player\] (\S+) \([^)]*\): (.*)$/
const STACK = /^(\tat |\s+at |Caused by: |\t\.\.\. \d+ more|\s*Suppressed: )/

function exceptionCode(line: string): DiagnosisCode {
  if (/UnknownHostException/.test(line)) return 'DNS_NOT_FOUND'
  if (/ConnectTimeoutException|timed out/i.test(line)) return 'CONN_TIMEOUT'
  if (/Connection refused/i.test(line)) return 'CONN_REFUSED'
  if (/NoRouteToHost|Network is unreachable|Host is unreachable/i.test(line)) return 'HOST_UNREACHABLE'
  return 'UNKNOWN'
}

export function createLogParser(onDiagnosis: (d: Diagnosis) => void) {
  // An "unable to connect" line waits for its exception line.
  let pendingConnect: { player: string } | null = null
  // An unexplained ERROR collects its stack trace until the next log line.
  let pendingError: { lines: string[] } | null = null

  const flushError = (): void => {
    if (pendingError) onDiagnosis(diagnosis('UNKNOWN', { detail: pendingError.lines.join('\n').slice(0, 4000) }))
    pendingError = null
  }

  const handleMessage = (level: string, msg: string): void => {
    const pm = PLAYER.exec(msg)
    if (pm) {
      const [, player, rest] = pm as unknown as [string, string, string]
      if (/^unable to connect to server /.test(rest)) { pendingConnect = { player }; return }
      const dc = /^disconnected while connecting to \S+: (.*)$/.exec(rest)
      if (dc) {
        const text = kickText(dc[1]!)
        const code = classifyKick(text)
        onDiagnosis(diagnosis(code, { player, detail: text }))
        return
      }
      const k = /^kicked from server \S+: (.*)$/.exec(rest)
      if (k) {
        const text = kickText(k[1]!)
        onDiagnosis(diagnosis(classifyKick(text), { player, detail: text, severity: 'info' }))
        return
      }
      return
    }
    if (/^Can't bind to /.test(msg)) return onDiagnosis(diagnosis('LOCAL_PORT_IN_USE', { detail: msg }))
    if (/^Your configuration is invalid|^Unable to read\/load\/save your velocity\.toml/.test(msg)) return onDiagnosis(diagnosis('VELOCITY_CONFIG_INVALID', { detail: msg }))
    if (/^The connection to the remote server was unexpectedly closed\./.test(msg)) return onDiagnosis(diagnosis('FORWARDING_UNEXPECTED', { detail: msg }))
    if (level === 'ERROR') pendingError = { lines: [msg] }
  }

  return {
    line(raw: string): void {
      const line = raw.replace(ANSI, '').replace(/\r$/, '')
      if (line.trim() === '') return
      const head = HEAD.exec(line)
      if (!head) {
        // A continuation: exception or stack line.
        if (pendingConnect) {
          const code = exceptionCode(line)
          const { player } = pendingConnect
          pendingConnect = null
          onDiagnosis(diagnosis(code, { player, detail: line }))
          return
        }
        if (pendingError) { if (pendingError.lines.length < 60) pendingError.lines.push(line); return }
        if (STACK.test(line)) return
        return
      }
      // A new log line closes whatever was pending.
      if (pendingConnect) { onDiagnosis(diagnosis('UNKNOWN', { player: pendingConnect.player, detail: 'unable to connect, no reason given' })); pendingConnect = null }
      flushError()
      handleMessage(head[1]!, head[2]!)
    },
    flush(): void {
      if (pendingConnect) { onDiagnosis(diagnosis('UNKNOWN', { player: pendingConnect.player, detail: 'unable to connect, no reason given' })); pendingConnect = null }
      flushError()
    }
  }
}
