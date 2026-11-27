import { existsSync } from 'node:fs'
import { join } from 'node:path'

// Resolves the `java` executable Velocity is spawned with.
// Order: explicit JAVA_BIN override > bundled JRE (packaged) > system 'java'.
// Pure + deps-injected so it unit-tests without Electron.
export function resolveJavaBin(deps: {
  isPackaged?: boolean
  resourcesPath?: string
  env?: NodeJS.ProcessEnv
  exists?: (p: string) => boolean
  platform?: NodeJS.Platform
} = {}): string {
  const env = deps.env ?? process.env
  const exists = deps.exists ?? existsSync
  const platform = deps.platform ?? process.platform
  const resourcesPath = deps.resourcesPath ?? process.resourcesPath

  const override = env.JAVA_BIN
  if (typeof override === 'string' && override.trim() !== '') return override

  const binName = platform === 'win32' ? 'java.exe' : 'java'
  if (deps.isPackaged && resourcesPath) {
    const bundled = join(resourcesPath, 'jre', 'bin', binName)
    if (exists(bundled)) return bundled
  }
  return 'java'
}
