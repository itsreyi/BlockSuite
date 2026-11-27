// Single source of user-facing text for every way the Reverse Proxy can fail.
// Producers (probe, Velocity log parser, tunnel, orchestrator) emit codes; the
// renderer looks the text up here. Add a code by adding an entry.
export type DiagnosisCategory = 'setup' | 'server' | 'network' | 'account' | 'bug'
export type DiagnosisSeverity = 'error' | 'warning' | 'info'

export interface CatalogueEntry {
  category: DiagnosisCategory
  severity: DiagnosisSeverity
  title: string
  explain: string
  fix: string[]
}

const entry = (category: DiagnosisCategory, severity: DiagnosisSeverity, title: string, explain: string, fix: string[]): CatalogueEntry =>
  ({ category, severity, title, explain, fix })

export const CATALOGUE = {
  // ---- setup: fixable in Block Suite's own settings
  DEST_NOT_CONFIGURED: entry('setup', 'error', 'No destination set',
    'Block Suite does not know which Minecraft server to send players to.',
    ['Enter your server address and port in the Destination card.']),
  DEST_INVALID: entry('setup', 'error', 'Invalid destination',
    'The destination address or port is not valid.',
    ['Use a host name or IP address and a port between 1 and 65535.']),
  LOCAL_PORT_IN_USE: entry('setup', 'error', 'Local port already in use',
    'Block Suite runs its proxy on a local port that another program is already using.',
    ['Close other Minecraft proxies or servers running on this PC (Velocity, BungeeCord, another Block Suite).', 'Restart Block Suite and try again.']),
  NOT_MINECRAFT: entry('setup', 'error', 'Not a Minecraft Java server',
    'Something answered at this address, but it does not speak the Minecraft Java protocol.',
    ['Check the port: the default Minecraft Java port is 25565.', 'Make sure the address points to the Minecraft server, not to a website or panel.']),
  BEDROCK_SUSPECTED: entry('setup', 'error', 'Bedrock servers are not supported',
    'This looks like a Bedrock Edition server. Block Suite works with Minecraft Java Edition.',
    ['Point Block Suite at a Java Edition server.']),
  FORWARDING_SECRET_MISSING: entry('setup', 'error', 'Forwarding secret missing',
    'Modern and Legacy forwarding need the same secret in Block Suite and on your server, but none is set in Block Suite.',
    ['Open Customize > Forwarding and paste the secret from your server.', 'Or choose None if your server does not use forwarding.']),
  NEEDS_MODERN_FORWARDING: entry('setup', 'error', 'Your server expects Velocity modern forwarding',
    'Your server is configured for Velocity (modern forwarding), but Block Suite is not sending it.',
    ['Open Customize > Forwarding and choose Modern.', 'Paste the secret from your server\'s config/paper-global.yml (proxies.velocity.secret).']),
  MODERN_SECRET_MISMATCH: entry('setup', 'error', 'Forwarding secret does not match',
    'Your server rejected the forwarding data: the secret in Block Suite differs from the one on your server.',
    ['Copy proxies.velocity.secret from config/paper-global.yml into Customize > Forwarding, exactly as written.']),
  NEEDS_LEGACY_FORWARDING: entry('setup', 'error', 'Your server expects BungeeCord forwarding',
    'Your server has BungeeCord mode enabled, but Block Suite is not sending BungeeCord forwarding.',
    ['Open Customize > Forwarding and choose Legacy.', 'Or set bungeecord: false in spigot.yml if you do not want IP forwarding.']),
  FORWARDING_UNEXPECTED: entry('setup', 'error', 'Your server is not set up for this forwarding mode',
    'Block Suite sends player forwarding data that your server is not configured to accept.',
    ['Either set Customize > Forwarding to None,', 'or enable the matching mode on your server: Modern = proxies.velocity in paper-global.yml, Legacy = bungeecord: true in spigot.yml.']),
  // ---- server: the destination server's own config or rules
  SERVER_ONLINE_MODE: entry('server', 'error', 'Your server is in online mode',
    'A server behind a proxy must not authenticate players itself. Block Suite (Velocity) does that instead.',
    ['Set online-mode=false in server.properties.', 'Then enable Velocity modern forwarding on the server and choose Modern in Customize > Forwarding, so player identities stay verified.']),
  MODDED_SERVER: entry('server', 'error', 'Modded server (Forge / NeoForge)',
    'Forge and NeoForge servers use a login handshake the proxy cannot pass through.',
    ['Use a Paper, Spigot, Fabric or vanilla server.', 'Fabric needs a forwarding mod such as FabricProxy-Lite.']),
  ANTI_PROXY: entry('server', 'error', 'Your server blocks proxies',
    'A plugin on your server refuses connections that come through a proxy.',
    ['Allow Block Suite in that plugin (BungeeGuard, TCPShield, OnlyProxyJoin or similar), or remove it.']),
  THROTTLED: entry('server', 'warning', 'Your server is throttling connections',
    'Your server refused the connection because too many arrived from the same address in a short time.',
    ['Set connection-throttle to -1 in bukkit.yml: behind a proxy every player shares the proxy\'s address.']),
  STATUS_HIDDEN: entry('server', 'warning', 'Server hides its status',
    'The server closed the status check without answering. Some servers turn status replies off or sit behind a protection service.',
    ['You can still go online. If players cannot join, the in-app logs will show why.']),
  NOT_WHITELISTED: entry('server', 'info', 'Whitelist on the server',
    'Your server has a whitelist. Only listed players can join.',
    ['Add the player to the whitelist on your server, or turn the server whitelist off.']),
  BANNED: entry('server', 'info', 'Banned on the server',
    'Your server refused this player because they are banned there.',
    ['Unban the player on your server if this is a mistake.']),
  SERVER_FULL: entry('server', 'warning', 'Server full',
    'Your server reached its player limit.',
    ['Raise max-players in server.properties.']),
  VERSION_MISMATCH: entry('server', 'warning', 'Minecraft version mismatch',
    'The player\'s Minecraft version is not supported by your server.',
    ['Turn on Customize > Compatibility to let players on other versions join.']),
  KICKED_OTHER: entry('server', 'info', 'Kicked by your server',
    'Your server refused or removed the player. The reason it gave is shown below.',
    ['Check your server\'s plugins or log for this message.']),
  // ---- network
  DNS_NOT_FOUND: entry('network', 'error', 'Address not found',
    'The destination host name does not exist.',
    ['Check the spelling of the address.', 'Use the server\'s IP address instead of a name.']),
  CONN_REFUSED: entry('network', 'error', 'Connection refused',
    'Nothing is listening at this address and port: the server is off or the port is wrong.',
    ['Start your Minecraft server.', 'Check the port matches server-port in server.properties.']),
  CONN_TIMEOUT: entry('network', 'error', 'No answer from the server',
    'The server did not answer. A firewall may be blocking it, or the address points to the wrong machine.',
    ['Check the address and that the server PC is on.', 'Allow the server port in the firewall of the machine running the server.']),
  HOST_UNREACHABLE: entry('network', 'error', 'Server unreachable',
    'This PC has no network route to the server.',
    ['Check that both machines are on the same network, or use the server\'s public address.']),
  LOGIN_CHECK_INCONCLUSIVE: entry('network', 'warning', 'Login check inconclusive',
    'The server answered the status check but closed or ignored the test login, so its login rules are unknown.',
    ['You can still go online. If players cannot join, the in-app logs will show why.']),
  CONTROL_PLANE_UNREACHABLE: entry('network', 'error', 'Cannot reach Block Suite',
    'This PC could not reach the Block Suite servers.',
    ['Check your internet connection.', 'Allow Block Suite through your firewall or antivirus.']),
  RELAY_UNREACHABLE: entry('network', 'error', 'Cannot reach the Block Suite relay',
    'This PC could not connect to the Block Suite relay.',
    ['Check your internet connection.', 'Allow Block Suite through your firewall or antivirus.']),
  ARTIFACT_DOWNLOAD_FAILED: entry('network', 'error', 'Download failed',
    'A required component (Velocity or the Block Suite plugin) could not be downloaded.',
    ['Check your internet connection and restart Block Suite.']),
  // ---- account / service
  SESSION_REPLACED: entry('account', 'error', 'Opened on another PC',
    'Your address went online from another Block Suite session, which replaced this one.',
    ['Close the other session, then go online again here.']),
  TOKEN_REJECTED: entry('account', 'error', 'Session rejected by the relay',
    'The relay no longer accepts this session.',
    ['Log out and log in again.']),
  ACCOUNT_BANNED: entry('account', 'error', 'Account banned',
    'This Block Suite account is banned.',
    ['Contact us on Discord if you think this is a mistake.']),
  NO_WILDCARD: entry('account', 'error', 'No address claimed',
    'Claim your .mineroute.net address before going online.',
    ['Claim an address on the start screen.']),
  RELAY_FULL: entry('account', 'warning', 'Relay busy',
    'The relay is at capacity. Block Suite keeps retrying.',
    ['Wait a moment; it reconnects by itself.']),
  RELAY_RESTARTING: entry('account', 'warning', 'Relay restarting',
    'The relay is restarting. Block Suite keeps retrying.',
    ['Wait a moment; it reconnects by itself.']),
  // ---- bug
  JAVA_MISSING: entry('bug', 'error', 'Java could not start',
    'The Java runtime bundled with Block Suite could not be started.',
    ['Reinstall Block Suite.', 'If it keeps happening, copy the report and send it to us on Discord.']),
  ARTIFACT_MISSING: entry('bug', 'error', 'Component missing',
    'A required component is missing after it should have been installed.',
    ['Restart Block Suite.', 'If it keeps happening, copy the report and send it to us on Discord.']),
  VELOCITY_CONFIG_INVALID: entry('bug', 'error', 'Proxy configuration rejected',
    'The proxy rejected the configuration Block Suite generated.',
    ['Copy the report and send it to us on Discord.']),
  VELOCITY_CRASH: entry('bug', 'error', 'Proxy stopped unexpectedly',
    'The proxy inside Block Suite crashed.',
    ['Go online again.', 'Copy the report and send it to us on Discord.']),
  VELOCITY_READY_TIMEOUT: entry('bug', 'error', 'Proxy did not start',
    'The proxy inside Block Suite did not finish starting.',
    ['Go online again.', 'Copy the report and send it to us on Discord.']),
  UNKNOWN: entry('bug', 'error', 'Unexpected error',
    'Something went wrong that Block Suite does not recognise.',
    ['Copy the report and send it to us on Discord.'])
} as const satisfies Record<string, CatalogueEntry>

export type DiagnosisCode = keyof typeof CATALOGUE

export interface Diagnosis {
  code: DiagnosisCode
  category: DiagnosisCategory
  severity: DiagnosisSeverity
  detail?: string
  player?: string
  at: string
}

export function diagnosis(
  code: DiagnosisCode,
  extra: { detail?: string; player?: string; severity?: DiagnosisSeverity; at?: string } = {}
): Diagnosis {
  const e = CATALOGUE[code]
  const d: Diagnosis = { code, category: e.category, severity: extra.severity ?? e.severity, at: extra.at ?? new Date().toISOString() }
  if (extra.detail !== undefined) d.detail = extra.detail
  if (extra.player !== undefined) d.player = extra.player
  return d
}

// Codes the user can fix in Block Suite's own Customize dialog.
const FIXABLE_IN_APP = new Set<DiagnosisCode>([
  'NEEDS_MODERN_FORWARDING', 'MODERN_SECRET_MISMATCH', 'NEEDS_LEGACY_FORWARDING',
  'FORWARDING_UNEXPECTED', 'FORWARDING_SECRET_MISSING', 'VERSION_MISMATCH'
])
export const fixableInApp = (code: DiagnosisCode): boolean => FIXABLE_IN_APP.has(code)

export const TROUBLESHOOTING_URL = 'https://block-suite.net/wiki/troubleshooting'
export const wikiAnchor = (code: DiagnosisCode): string => code.toLowerCase().replace(/_/g, '-')

export type DiagnoseStepId = 'local' | 'dns' | 'connect' | 'minecraft' | 'login'
export type StepStatus = 'ok' | 'warning' | 'error' | 'skipped'
export interface DiagnoseStep { id: DiagnoseStepId; status: StepStatus; diagnoses: Diagnosis[] }
export interface DiagnoseResult { steps: DiagnoseStep[]; verdict: 'ok' | 'warning' | 'error' }

export function stepStatus(ds: Diagnosis[]): StepStatus {
  if (ds.some((d) => d.severity === 'error')) return 'error'
  if (ds.some((d) => d.severity === 'warning')) return 'warning'
  return 'ok'
}
export function overallVerdict(steps: DiagnoseStep[]): DiagnoseResult['verdict'] {
  if (steps.some((s) => s.status === 'error')) return 'error'
  if (steps.some((s) => s.status === 'warning')) return 'warning'
  return 'ok'
}
