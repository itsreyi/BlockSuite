// Minecraft Server List Ping wire codec (status ping only). Pure, no sockets.
import type { MotdRun } from '../../shared/mcping'

export function writeVarInt(value: number): Buffer {
  const out: number[] = []
  let v = value | 0
  for (;;) {
    if ((v & ~0x7f) === 0) { out.push(v & 0x7f); break }
    out.push((v & 0x7f) | 0x80)
    v >>>= 7
  }
  return Buffer.from(out)
}

export function readVarInt(buf: Buffer, offset: number): { value: number; size: number } {
  let value = 0
  let size = 0
  let byte: number
  do {
    if (offset + size >= buf.length) throw new Error('varint out of bounds')
    byte = buf[offset + size]
    value |= (byte & 0x7f) << (7 * size)
    size++
    if (size > 5) throw new Error('varint too long')
  } while ((byte & 0x80) !== 0)
  return { value, size }
}

function packet(body: Buffer): Buffer {
  return Buffer.concat([writeVarInt(body.length), body])
}

export function buildHandshake(host: string, port: number): Buffer {
  const hostBuf = Buffer.from(host, 'utf8')
  const portBuf = Buffer.alloc(2)
  portBuf.writeUInt16BE(port & 0xffff, 0)
  return packet(Buffer.concat([
    writeVarInt(0x00),   // packet id: handshake
    writeVarInt(-1),     // protocol version: -1 (just pinging)
    writeVarInt(hostBuf.length),
    hostBuf,
    portBuf,
    writeVarInt(1)       // next state: status
  ]))
}

export function buildStatusRequest(): Buffer {
  return packet(writeVarInt(0x00)) // packet id: status request, empty body
}

export function parseStatusResponse(buf: Buffer): { json: string; consumed: number } | null {
  let len: { value: number; size: number }
  try { len = readVarInt(buf, 0) } catch { return null }
  const total = len.size + len.value
  if (buf.length < total) return null
  let off = len.size
  const id = readVarInt(buf, off); off += id.size
  if (id.value !== 0x00) throw new Error(`unexpected packet id ${id.value}`)
  const strLen = readVarInt(buf, off); off += strLen.size
  if (off + strLen.value > total) return null
  const json = buf.toString('utf8', off, off + strLen.value)
  return { json, consumed: total }
}

export function flattenMotd(description: unknown): string {
  let text = ''
  const walk = (node: unknown): void => {
    if (typeof node === 'string') { text += node; return }
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>
      if (typeof o.text === 'string') text += o.text
      if (Array.isArray(o.extra)) o.extra.forEach(walk)
    }
  }
  walk(description)
  return text.replace(/§./g, '') // strip legacy § color codes
}

// Minecraft's 16 legacy colours (§0-§f) as hex.
const LEGACY_COLORS: Record<string, string> = {
  '0': '#000000', '1': '#0000aa', '2': '#00aa00', '3': '#00aaaa', '4': '#aa0000', '5': '#aa00aa',
  '6': '#ffaa00', '7': '#aaaaaa', '8': '#555555', '9': '#5555ff', a: '#55ff55', b: '#55ffff',
  c: '#ff5555', d: '#ff55ff', e: '#ffff55', f: '#ffffff'
}
// Named colours as they appear in chat components.
const NAMED_COLORS: Record<string, string> = {
  black: '#000000', dark_blue: '#0000aa', dark_green: '#00aa00', dark_aqua: '#00aaaa', dark_red: '#aa0000',
  dark_purple: '#aa00aa', gold: '#ffaa00', gray: '#aaaaaa', grey: '#aaaaaa', dark_gray: '#555555',
  dark_grey: '#555555', blue: '#5555ff', green: '#55ff55', aqua: '#55ffff', red: '#ff5555',
  light_purple: '#ff55ff', yellow: '#ffff55', white: '#ffffff'
}

type Style = Omit<MotdRun, 'text'>

function cleaned(text: string, s: Style): MotdRun {
  const run: MotdRun = { text }
  if (s.color) run.color = s.color
  if (s.bold) run.bold = true
  if (s.italic) run.italic = true
  if (s.underline) run.underline = true
  if (s.strikethrough) run.strikethrough = true
  if (s.obfuscated) run.obfuscated = true
  return run
}

// Parse a legacy string (may contain § codes) into runs, starting from `base`.
// A colour code resets formatting (Minecraft behaviour); §r resets everything.
function parseLegacy(str: string, base: Style, out: MotdRun[]): void {
  let style: Style = { ...base }
  let cur = ''
  const flush = (): void => { if (cur) { out.push(cleaned(cur, style)); cur = '' } }
  for (let i = 0; i < str.length; i++) {
    const ch = str[i]
    if (ch === '§' && i + 1 < str.length) {
      const code = str[i + 1].toLowerCase()
      i++
      if (LEGACY_COLORS[code]) { flush(); style = { color: LEGACY_COLORS[code] } }
      else if (code === 'l') { flush(); style = { ...style, bold: true } }
      else if (code === 'o') { flush(); style = { ...style, italic: true } }
      else if (code === 'n') { flush(); style = { ...style, underline: true } }
      else if (code === 'm') { flush(); style = { ...style, strikethrough: true } }
      else if (code === 'k') { flush(); style = { ...style, obfuscated: true } }
      else if (code === 'r') { flush(); style = { ...base } }
      // unknown code: ignore the marker
    } else {
      cur += ch
    }
  }
  flush()
}

function walkComponent(node: unknown, inherited: Style, out: MotdRun[]): void {
  if (typeof node === 'string') { parseLegacy(node, inherited, out); return }
  if (Array.isArray(node)) { node.forEach((n) => walkComponent(n, inherited, out)); return }
  if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>
    const style: Style = { ...inherited }
    if (typeof o.color === 'string') {
      const c = o.color.startsWith('#') ? o.color : NAMED_COLORS[o.color]
      if (c) style.color = c
    }
    if (o.bold !== undefined) style.bold = !!o.bold
    if (o.italic !== undefined) style.italic = !!o.italic
    if (o.underlined !== undefined) style.underline = !!o.underlined
    if (o.strikethrough !== undefined) style.strikethrough = !!o.strikethrough
    if (o.obfuscated !== undefined) style.obfuscated = !!o.obfuscated
    if (typeof o.text === 'string') parseLegacy(o.text, style, out)
    if (Array.isArray(o.extra)) o.extra.forEach((n) => walkComponent(n, style, out))
  }
}

// Decode a server description into styled runs, preserving colours, formatting,
// and newlines so the renderer can show the MOTD exactly like the game does.
export function parseMotd(description: unknown): MotdRun[] {
  const out: MotdRun[] = []
  walkComponent(description, {}, out)
  return out
}
