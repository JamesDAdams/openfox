export function mcpStatusColor(status: string): string {
  switch (status) {
    case 'connected':
      return 'text-accent-success'
    case 'error':
      return 'text-accent-error'
    case 'disabled':
      return 'text-text-muted'
    default:
      return 'text-text-muted'
  }
}

export function mcpStatusDot(status: string): string {
  switch (status) {
    case 'connected':
      return '●'
    case 'error':
      return '✕'
    default:
      return '○'
  }
}

export function formatTokens(n: number): string {
  if (n >= 1000) return `~${(n / 1000).toFixed(1)}K`
  return `~${n}`
}

/**
 * Whether a server can be authorized with OAuth: HTTP transport, and no static headers that OAuth
 * would shadow (a stored token strips the Authorization header, which would break a header-only server).
 */
export function mcpOAuthAvailable(config: {
  transport?: string
  oauth?: boolean
  headers?: Record<string, string>
}): boolean {
  if (config.transport !== 'http') return false
  return config.oauth === true || !config.headers || Object.keys(config.headers).length === 0
}
