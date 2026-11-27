export interface Session {
  discordId: string
  username: string
  avatarUrl: string
}

export interface UpdateCheck {
  status: 'none' | 'updating' | 'error'
  version: string | null
}
