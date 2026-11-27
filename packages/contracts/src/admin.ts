export type BanStatus = 'active' | 'expired' | 'lifted'
export type BanDuration = '1h' | '1d' | '7d' | '30d' | 'permanent' | { until: string }

// One page of a list. hasMore says whether a next (users) or older (audit)
// page exists, so the client never needs to know the page size.
export interface AdminPage<T> { rows: T[]; hasMore: boolean }
export interface AdminUserRow {
  id: string; discordId: string; username: string; avatarUrl: string | null
  createdAt: string; lastSeen: string | null; wildcard: string | null
  ban: 'active' | 'expired' | null; bannedUntil: string | null
  modinjectActiveTokens: number; reverseProxyOnline: boolean
}
export interface AdminSearchWildcard { label: string; userId: string; username: string; reverseProxyOnline: boolean; modinjectActiveTokens: number }
export interface AdminSearchPlayer { playerUuid: string; username: string; wildcards: number; lastAt: string }
export interface AdminSearchResult {
  query: { raw: string; label: string | null; discordId: string | null; uuid: string | null }
  users: AdminPage<AdminUserRow>; wildcards: AdminPage<AdminSearchWildcard>; players: AdminPage<AdminSearchPlayer>
}
export interface AdminBan {
  id: string; userId: string; username: string; reason: string; createdBy: string; createdAt: string
  expiresAt: string | null; liftedAt: string | null; liftedBy: string | null; liftReason: string | null; status: BanStatus
}
export interface AdminAuditRow {
  id: string; at: string; adminDiscordId: string | null; action: string
  targetUserId: string | null; target: string | null; reason: string | null; details: unknown; ip: string | null
}
export interface AdminCaptureCounts { general: number; chat: number; commands: number; focused: number; total: number }
export interface AdminUserDetail {
  user: AdminUserRow
  sessions: { id: string; createdAt: string; lastSeen: string; expiresAt: string }[]
  bans: AdminBan[]
  modules: {
    reverseProxy: { wildcard: string; online: boolean; tunnelSessions: number; lastTunnelAt: string | null; connections: number; trafficBytes: number } | null
    capture: ({ module: string } & AdminCaptureCounts)[]
  }
  audit: AdminAuditRow[]
}
export interface AdminDashboardData {
  users: { total: number; new1d: number; new7d: number; new30d: number; daily: { day: string; count: number }[] } // day: UTC date, YYYY-MM-DD
  reverseProxy: { tunnelsOnline: number; peakToday: number; playersNow: number; trafficTodayBytes: number; traffic7dBytes: number }
  capture: { module: string; perMinute: { minute: string; count: number }[] }[]
  modinject: { clientsOnline: number; activeTokens: number; events24h: number }
}
export interface AdminServiceStatus {
  state: 'ok' | 'stale' | 'unknown'
  generatedAt: string | null
  checks: Record<string, 'ok' | 'fail'>
  diskPct: number | null; certDays: number | null; loginFailures: number | null
  backup: { result: string | null; at: string | null }
}
export interface AdminDashboard extends AdminDashboardData { service: AdminServiceStatus; appVersion: string | null }
// trafficBytes is null while connections are open: the relay reports byte counts only when a connection closes.
export interface AdminLiveTunnel { wildcard: string; userId: string; username: string; since: string; playersNow: number; trafficBytes: number | null }
export type AdminLiveModinject = { wildcard: string; userId: string; username: string; clients: { playerUuid: string; username: string; ip: string | null }[] }[]
export interface AdminConnection { id: string; ip: string | null; startedAt: string; trafficBytes: number | null }
export interface AdminActionResult {
  ok: true
  tunnel?: 'closed' | 'not_online' | 'failed' | 'no_wildcard'
  sessionsRevoked?: number
  until?: string | null
}

export type AdminCaptureCategory = 'all' | 'general' | 'chat' | 'commands' | 'focused'
export interface AdminCapturePlayer {
  playerUuid: string; username: string; ip: string | null; ipEventId: string | null
  general: number; chat: number; commands: number; focused: number
  firstAt: string; lastAt: string
}
export interface AdminCaptureEvent {
  id: string; at: string
  type: 'player_connect' | 'player_disconnect' | 'chat' | 'command'
  playerUuid: string; username: string; ip: string | null
  message: string | null; command: string | null; focused: boolean | null
}
export type AnalyticsDays = 7 | 30 | 90
export interface DayValue { day: string; value: number } // day: UTC YYYY-MM-DD
export interface AnalyticsGrowth {
  days: AnalyticsDays
  newUsers: DayValue[]; totalUsers: DayValue[]; newWildcards: DayValue[]
  headline: { totalUsers: number; newInRange: number; newInPreviousRange: number }
}
export interface AnalyticsActivity {
  days: AnalyticsDays
  dau: DayValue[]; wau: DayValue[]; mau: DayValue[]; logins: DayValue[]
  tunnelHours: DayValue[]; avgSessionMinutes: DayValue[]
  headline: { dauToday: number; mau: number; stickiness: number | null } // dau/mau of the last day, null when mau = 0
}
export interface AnalyticsServers {
  days: AnalyticsDays
  peakTunnels: DayValue[]; playerConnections: DayValue[]; uniquePlayers: DayValue[]; uniquePlayerIps: DayValue[]; trafficBytes: DayValue[]
  headline: { peakTunnels: number; playerConnections: number }
}
export interface AnalyticsCapture {
  days: AnalyticsDays
  general: DayValue[]; chat: DayValue[]; commands: DayValue[]; focused: DayValue[]
  headline: { general: number; chat: number; commands: number; focused: number }
}
export interface AnalyticsModinject {
  days: AnalyticsDays
  events: DayValue[]; players: DayValue[]; newTokens: DayValue[]; activeWildcards: DayValue[]
  headline: { events: number; players: number }
}
export interface AnalyticsModeration {
  days: AnalyticsDays
  bansCreated: DayValue[]; bansLifted: DayValue[]
  headline: { activeBans: number }
}
export interface RetentionCohort { week: string; size: number; w1: number | null; w2: number | null; w4: number | null; w8: number | null } // week: Monday UTC YYYY-MM-DD; shares 0..1
export interface AnalyticsRetention { cohorts: RetentionCohort[] } // last 12 signup weeks, oldest first

export interface AdminEventRow {
  id: string; at: string; wildcard: string; module: string
  type: 'player_connect' | 'player_disconnect' | 'chat' | 'command' | 'state'
  playerUuid: string; username: string; ip: string | null
  message: string | null; command: string | null; focused: boolean | null
  serverHost: string | null; locationKind: string | null; worldName: string | null; sessionMillis: number | null
}
export interface AdminPlayerDetail {
  playerUuid: string
  names: { username: string; firstAt: string; lastAt: string }[]
  seenOn: ({ wildcard: string; userId: string; ownerUsername: string; module: string; firstAt: string; lastAt: string; ip: string | null; ipEventId: string | null } & AdminCaptureCounts)[]
  onlineNow: { wildcard: string; ip: string | null }[]          // from presence, masked
  snapshots: { wildcard: string; worlds: { name: string; lastPlayed: number | null }[]; servers: { name: string; address: string; motd: string; players: string }[]; updatedAt: string }[]
  sameNameOtherUuids: { playerUuid: string; username: string; lastAt: string }[]   // cap 10
}

export interface AdminModinjectWildcardRow { label: string; userId: string; username: string; activeTokens: number; clientsOnline: number; events7d: number; players7d: number; lastEventAt: string | null }
export interface AdminModinjectOverview {
  clientsOnline: number; wildcardsOnline: number
  tokens: { active: number; revoked: number; total: number; wildcardsWithActive: number }
  events: { d1: number; d7: number }; players: { d1: number; d7: number }
  wildcards: AdminPage<AdminModinjectWildcardRow>
}
export interface AdminModinjectToken { id: string; label: string | null; createdAt: string; revokedAt: string | null }
export interface AdminModinjectWildcardDetail {
  label: string; userId: string; username: string
  tokens: AdminModinjectToken[]
  online: { playerUuid: string; username: string; ip: string | null }[]
  snapshots: { playerUuid: string; worlds: { name: string; lastPlayed: number | null }[]; servers: { name: string; address: string; motd: string; players: string }[]; updatedAt: string }[]
}
