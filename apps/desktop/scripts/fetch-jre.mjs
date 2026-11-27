// Downloads a sha256-verified Temurin 21 JRE for the CURRENT host OS (x64) into
// apps/desktop/resources/jre/ for electron-builder to bundle. Idempotent: a
// matching .sha256 marker skips the download. Never commit resources/jre/.
//
// The JRE must match the OS being packaged, so this fetches for the host it runs
// on: build the Windows installer on Windows, the Linux AppImage on Linux (WSL).
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const JRE_DIR = join(HERE, '..', 'resources', 'jre')
const MARKER = join(JRE_DIR, '.sha256')

const isWin = process.platform === 'win32'
const OS = isWin ? 'windows' : 'linux'
const BIN = join(JRE_DIR, 'bin', isWin ? 'java.exe' : 'java')
const ARCHIVE = join(JRE_DIR, isWin ? 'temurin.zip' : 'temurin.tar.gz')

// Adoptium: latest Temurin 21 JRE binary + its metadata (checksum) for host x64.
const API = `https://api.adoptium.net/v3/assets/latest/21/hotspot`
  + `?image_type=jre&os=${OS}&architecture=x64&vendor=eclipse`

async function fetchJson(url) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`)
  return res.json()
}

async function download(url, dest) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`download ${url} -> HTTP ${res.status}`)
  // Buffer the whole file, then write once. A ~180MB build-tool download fits in
  // memory, and this avoids the Web-Streams interop bugs on older Node (Node 18's
  // Readable.fromWeb could truncate a large binary → sha256 mismatch). The
  // checksum verification downstream still catches any corruption.
  const buf = Buffer.from(await res.arrayBuffer())
  writeFileSync(dest, buf)
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function extract(archive, tmp) {
  if (isWin) {
    return spawnSync('powershell', ['-NoProfile', '-Command',
      `Expand-Archive -Path '${archive}' -DestinationPath '${tmp}' -Force`], { stdio: 'inherit' })
  }
  mkdirSync(tmp, { recursive: true })
  return spawnSync('tar', ['-xzf', archive, '-C', tmp], { stdio: 'inherit' })
}

async function main() {
  const assets = await fetchJson(API)
  const pkg = assets?.[0]?.binary?.package
  const wantSha = pkg?.checksum
  const link = pkg?.link
  const version = assets?.[0]?.version?.semver ?? 'unknown'
  if (!wantSha || !link) throw new Error(`Adoptium API returned no package link/checksum for ${OS}`)

  if (existsSync(BIN) && existsSync(MARKER) && readFileSync(MARKER, 'utf8').trim() === wantSha) {
    console.log(`JRE already present (${OS} ${version}, sha ${wantSha.slice(0, 12)}…) — skipping.`)
    return
  }

  // Start clean so a previous partial extract is never treated as valid.
  rmSync(JRE_DIR, { recursive: true, force: true })
  mkdirSync(JRE_DIR, { recursive: true })

  // Any failure below leaves no partial resources/jre/ behind: one catch cleans
  // the whole dir so a later run never treats an interrupted download/extract as
  // valid, then rethrows for the top-level non-zero exit.
  try {
    console.log(`Downloading Temurin ${version} JRE (${OS} x64)…`)
    await download(link, ARCHIVE)

    const gotSha = sha256(ARCHIVE)
    if (gotSha !== wantSha) throw new Error(`sha256 mismatch: got ${gotSha}, want ${wantSha}`)
    console.log('Checksum verified. Extracting…')

    // Extract, then flatten the single top-level jdk-…-jre/ folder into resources/jre/.
    const tmp = join(JRE_DIR, '_x')
    const r = extract(ARCHIVE, tmp)
    if (r.status !== 0) throw new Error(`extract failed (${isWin ? 'Expand-Archive' : 'tar'})`)

    const top = readdirSync(tmp)
    if (top.length !== 1) throw new Error(`unexpected archive layout: ${top}`)
    const inner = join(tmp, top[0])
    for (const entry of readdirSync(inner)) renameSync(join(inner, entry), join(JRE_DIR, entry))
    rmSync(tmp, { recursive: true, force: true })
    rmSync(ARCHIVE, { force: true })

    if (!existsSync(BIN)) throw new Error(`java binary missing after extract (${BIN})`)
    // Marker is written last, so it only exists for a fully-verified tree.
    writeFileSync(MARKER, wantSha, 'utf8')
    console.log(`JRE ready at ${JRE_DIR} (${OS} ${version}).`)
  } catch (err) {
    rmSync(JRE_DIR, { recursive: true, force: true })
    throw err
  }
}

main().catch((err) => { console.error('fetch-jre failed:', err.message); process.exit(1) })
