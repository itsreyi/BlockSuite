import { mkdirSync, writeFileSync, rmSync, existsSync } from 'fs'
import { join } from 'path'

// Writes velocity.toml, and forwarding.secret only when a secret is present.
// A prior secret left over from a mode that needed one (legacy/modern) must
// not linger in plaintext once the destination switches to `none`.
export function saveVelocityFiles(dir: string, files: { toml: string; secret: string | null }): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'velocity.toml'), files.toml, 'utf8')
  if (files.secret !== null) writeFileSync(join(dir, 'forwarding.secret'), files.secret, 'utf8')
  else { const p = join(dir, 'forwarding.secret'); if (existsSync(p)) rmSync(p) }
}
