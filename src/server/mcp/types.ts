import type { LLMToolDefinition } from '../llm/types.js'

export interface CachedToolInfo {
  name: string
  description?: string
  inputSchema: Record<string, unknown>
  estimatedTokens: number
}

export interface McpServerConfig {
  transport: 'stdio' | 'http'
  command?: string
  args?: string[]
  env?: Record<string, string>
  url?: string
  headers?: Record<string, string>
  /** Authorize against the server with OAuth instead of a static credential. HTTP transport only. */
  oauth?: boolean
  /**
   * Name announced during dynamic client registration. Overrides the default `OpenFox` for servers
   * that allowlist client names (Figma accepts only a handful) and reject everything else.
   */
  oauthClientName?: string
  disabledTools?: string[]
  cachedTools?: CachedToolInfo[]
  timeout?: number
  disabled?: boolean
  /** Optional icon URL shown in the MCP selector / cards. */
  icon?: string
  /** Optional human-readable description shown in settings and the MCP selector. */
  description?: string
  /** Optional opaque server settings passed through from the source (e.g. APM). */
  settings?: Record<string, unknown>
}

export interface McpServerState {
  name: string
  config: McpServerConfig
  status: 'connected' | 'disconnected' | 'error'
  tools: McpToolInfo[]
  estimatedTokens: number
  error?: string
  projectWorkdir?: string | undefined
  source?: 'config' | 'apm' | undefined
}

export interface McpToolInfo {
  name: string
  description?: string
  inputSchema: Record<string, unknown>
  enabled: boolean
  estimatedTokens: number
}

export interface McpManagerOptions {
  onServersChanged?: () => void
  onToolsDiscovered?: (serverName: string, tools: CachedToolInfo[]) => void
}

export interface McpToolDefinition extends LLMToolDefinition {
  serverName: string
}
