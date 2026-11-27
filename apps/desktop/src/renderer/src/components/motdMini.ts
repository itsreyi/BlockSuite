import type { MotdRun } from '../../../shared/mcping'

// Serialize decoded MOTD runs back to MiniMessage so the proxy's velocity.toml
// reproduces the destination's MOTD 1:1 (colours, bold/italic/underline/strike,
// spacing and newlines). Velocity parses the toml `motd` as MiniMessage.
export function motdRunsToMiniMessage(runs: MotdRun[]): string {
  return runs
    .map((r) => {
      let s = ''
      if (r.color) s += `<${r.color}>`
      if (r.bold) s += '<bold>'
      if (r.italic) s += '<italic>'
      if (r.underline) s += '<underlined>'
      if (r.strikethrough) s += '<strikethrough>'
      s += r.text.replace(/</g, '\\<').replace(/\n/g, '<newline>')
      return s
    })
    .join('<reset>')
}
