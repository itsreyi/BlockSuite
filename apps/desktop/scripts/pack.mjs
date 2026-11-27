// Runs electron-builder, guarding the source package.json.
//
// electron-builder (v25, pnpm workspace) rewrites the app's package.json IN PLACE
// while packaging — stripping `scripts` and `devDependencies` — and does not put
// it back. That silently breaks the source checkout (no more `dist`/`build`/`test`
// scripts). We snapshot package.json before, run the build, and always restore it
// afterwards if it changed. The packaged app.asar still gets electron-builder's
// trimmed copy; only the on-disk source is protected.
import { readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP_DIR = join(HERE, '..')
const PKG = join(APP_DIR, 'package.json')

const original = readFileSync(PKG, 'utf8')
try {
  const r = spawnSync('pnpm', ['exec', 'electron-builder'], { stdio: 'inherit', cwd: APP_DIR, shell: true })
  process.exitCode = r.status ?? 1
} finally {
  if (readFileSync(PKG, 'utf8') !== original) {
    writeFileSync(PKG, original)
    console.log('pack: restored apps/desktop/package.json (electron-builder had rewritten it).')
  }
}
