export type AppLogLevel = 'info' | 'warn' | 'error'

export interface AppLogEntry {
  time: string // ISO timestamp
  level: AppLogLevel
  message: string
}
