import { mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { CaptureConfig } from '../../shared/capture'
import type { ReverseProxyConfig } from '../../shared/reverseProxy'

interface Api {
  getIngestToken(): Promise<{ ingestToken: string; expiresAt: string }>
}

// Velocity's @DataDirectory for the plugin id "blocksuite" is
// <velocityDir>/plugins/blocksuite/; Velocity loads plugin jars from
// <velocityDir>/plugins/*.jar. The plugin reads config.json from its data dir.
export function createPluginSetup(deps: {
  api: Api
  resolvePluginJar: () => string | null
  getCaptureConfig: () => Promise<CaptureConfig>
  ensureViaJars: () => Promise<{ id: string; path: string }[]>
  velocityDir: string
  controlPlaneUrl: string
}) {
  return {
    async prepare(cfg: ReverseProxyConfig): Promise<void> {
      const jar = deps.resolvePluginJar()
      if (!jar) throw new Error('capture plugin not available')
      // Fetch the token BEFORE writing anything, so a token failure never leaves
      // a jar placed with no config (which would load an unconfigured plugin).
      const token = await deps.api.getIngestToken()
      const policy = await deps.getCaptureConfig()

      const pluginsDir = join(deps.velocityDir, 'plugins')
      mkdirSync(pluginsDir, { recursive: true })
      copyFileSync(jar, join(pluginsDir, 'blocksuite-plugin.jar'))

      const dataDir = join(pluginsDir, 'blocksuite')
      mkdirSync(dataDir, { recursive: true })
      writeFileSync(join(dataDir, 'config.json'), JSON.stringify({
        endpoint: deps.controlPlaneUrl,
        ingestToken: token.ingestToken,
        captureCommands: policy.captureCommands,
        selectedCommands: policy.selectedCommands,
        ...(typeof cfg.onlinePlayers === 'number' && Number.isInteger(cfg.onlinePlayers) && cfg.onlinePlayers >= 0
          ? { onlinePlayers: cfg.onlinePlayers }
          : {}),
        ...(cfg.whitelistEnabled
          ? {
              whitelistEnabled: true,
              whitelist: Array.isArray(cfg.whitelist) ? cfg.whitelist : [],
              ...(typeof cfg.whitelistMessage === 'string' && cfg.whitelistMessage.trim() !== ''
                ? { whitelistMessage: cfg.whitelistMessage }
                : {})
            }
          : {})
      }), 'utf8')

      // Version-compatibility plugins (best-effort, user toggle). Always clear the
      // stable-named jars first so toggling off removes them deterministically.
      rmSync(join(pluginsDir, 'viaversion.jar'), { force: true })
      rmSync(join(pluginsDir, 'viabackwards.jar'), { force: true })
      if (cfg.viaEnabled) {
        const jars = await deps.ensureViaJars()
        for (const { id, path } of jars) copyFileSync(path, join(pluginsDir, `${id}.jar`))
      }

      // Custom server icon: Velocity auto-loads server-icon.png from its dir.
      const iconPath = join(deps.velocityDir, 'server-icon.png')
      if (typeof cfg.iconDataUri === 'string' && cfg.iconDataUri.startsWith('data:image/')) {
        const b64 = cfg.iconDataUri.slice(cfg.iconDataUri.indexOf(',') + 1)
        writeFileSync(iconPath, Buffer.from(b64, 'base64'))
      } else {
        rmSync(iconPath, { force: true })
      }
    }
  }
}
