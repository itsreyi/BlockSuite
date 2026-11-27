export interface DesktopConfig {
  controlPlaneUrl: string
  relayAddr: string
  velocityPort: number
}

// A packaged (installed) build has no env set, so it must default to the
// production endpoints; a dev build defaults to the local stack. Env vars always
// override, so `CONTROL_PLANE_URL` / `RELAY_ADDR` still steer either build.
export function loadDesktopConfig(
  env: NodeJS.ProcessEnv,
  opts: { isPackaged?: boolean } = {}
): DesktopConfig {
  const prod = opts.isPackaged ?? false
  return {
    controlPlaneUrl: env.CONTROL_PLANE_URL ?? (prod ? 'https://api.mineroute.net' : 'http://localhost:8080'),
    relayAddr: env.RELAY_ADDR ?? (prod ? 'mineroute.net:25565' : '127.0.0.1:25565'),
    velocityPort: env.VELOCITY_PORT ? Number(env.VELOCITY_PORT) : 25577
  }
}
