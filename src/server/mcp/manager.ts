import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { StreamableHTTPClientTransportOptions } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import type { McpServerConfig, McpServerState, McpToolInfo, McpManagerOptions, CachedToolInfo } from './types.js'
import type { LLMToolDefinition } from '../llm/types.js'
import { logger } from '../utils/logger.js'
import { McpOAuthProvider } from './oauth-provider.js'
import { readMcpOAuthEntry } from './oauth-store.js'
import { sanitizeToolSchema } from '../llm/schema-sanitizer.js'

/**
 * The server may answer up to a polling interval after its own deadline, so the SDK request
 * timeout needs headroom beyond the wait a tool asks for.
 */
const TOOL_CALL_TIMEOUT_MARGIN_SECONDS = 30
/** Preserves the SDK's implicit 60s default when neither config nor tool arg sets a timeout. */
const TOOL_CALL_TIMEOUT_DEFAULT_SECONDS = 60
const TOOL_CALL_TIMEOUT_MAX_SECONDS = 3600

/** Default bound for each connection phase (initialize + tools/list) when the server sets no timeout. */
const CONNECT_TIMEOUT_DEFAULT_SECONDS = 30

/**
 * Timeout for one connection phase (initialize or tools/list). Uses the server's configured
 * timeout when set, otherwise 30s, so a silent or wedged server fails fast instead of hanging
 * the handshake for the SDK's request default.
 */
function connectTimeoutMs(configTimeout: number | undefined): number {
  const seconds =
    typeof configTimeout === 'number' && Number.isFinite(configTimeout) && configTimeout > 0
      ? configTimeout
      : CONNECT_TIMEOUT_DEFAULT_SECONDS
  return seconds * 1000
}

/**
 * Race a connection phase against a deadline. The losing promise gets a no-op catch so a late
 * rejection after the timeout never surfaces as an unhandled rejection.
 */
async function withConnectTimeout<T>(phase: Promise<T>, ms: number, label: string): Promise<T> {
  phase.catch(() => {})
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      phase,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms)
        timer.unref?.()
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function closeQuietly(client: Client | undefined, transport: Transport | null): Promise<void> {
  try {
    await client?.close()
  } catch {
    /* ignore close errors */
  }
  try {
    await transport?.close()
  } catch {
    /* ignore close errors */
  }
}

/** Max characters kept from a single stderr line before truncation (log noise guard). */
const STDERR_LINE_MAX_CHARS = 2000
/** Max stderr lines logged per server (a chatty server cannot flood the host log). */
const STDERR_LOG_LINE_BUDGET = 200

/**
 * Continuously drain a stdio transport's stderr pipe.
 *
 * A piped stderr with no reader deadlocks a chatty server once the OS pipe buffer fills:
 * the child blocks on write, stops answering JSON-RPC, and every call times out. Reading
 * forever keeps the pipe empty; logging is bounded (line length + line budget) so a noisy
 * server cannot flood the host log or grow memory.
 */
export function drainStderr(transport: Transport, name: string): void {
  // The SDK exposes the PassThrough synchronously when `stderr: 'pipe'` is set.
  const stream = (transport as unknown as { stderr?: NodeJS.ReadableStream | null }).stderr
  if (!stream || typeof stream.on !== 'function') return
  let buffered = ''
  let logged = 0
  const emit = (line: string): void => {
    if (logged >= STDERR_LOG_LINE_BUDGET) return
    logged++
    const text = line.length > STDERR_LINE_MAX_CHARS ? `${line.slice(0, STDERR_LINE_MAX_CHARS)}…` : line
    logger.debug('MCP server stderr', { name, line: text })
  }
  stream.on('data', (chunk: Buffer | string) => {
    buffered += chunk.toString()
    const lines = buffered.split(/\r?\n/)
    buffered = lines.pop() ?? ''
    for (const line of lines) emit(line)
    // A server writing without newlines must not grow the buffer without bound.
    if (buffered.length > STDERR_LINE_MAX_CHARS) {
      emit(buffered)
      buffered = ''
    }
  })
  stream.on('error', () => {
    /* stderr stream closed — nothing to drain */
  })
}

/**
 * Effective SDK request timeout in seconds.
 *
 * Assumption (accepted tradeoff): any numeric `timeout` tool argument is treated as a wait
 * duration in SECONDS for every MCP server. This only ever extends the timeout (never
 * shortens it) and is bounded by TOOL_CALL_TIMEOUT_MAX_SECONDS, so a third-party tool that
 * uses `timeout` in a different unit can at most delay a failure — it cannot lower a
 * configured timeout.
 *
 * The per-server config timeout is never lowered: neither the tool arg nor the cap can
 * shorten it (a server configured above the cap keeps its full configured timeout).
 */
function effectiveRequestTimeoutSeconds(configTimeout: number | undefined, args: Record<string, unknown>): number {
  const configSeconds =
    typeof configTimeout === 'number' && Number.isFinite(configTimeout) && configTimeout > 0 ? configTimeout : 0
  const arg = args['timeout']
  const argSeconds = typeof arg === 'number' && Number.isFinite(arg) && arg > 0 ? arg : 0
  const argCandidate =
    argSeconds > 0 ? Math.min(argSeconds + TOOL_CALL_TIMEOUT_MARGIN_SECONDS, TOOL_CALL_TIMEOUT_MAX_SECONDS) : 0
  const effective = Math.max(configSeconds, argCandidate)
  return effective > 0 ? effective : TOOL_CALL_TIMEOUT_DEFAULT_SECONDS
}

/**
 * The SDK merges requestInit headers after the ones it derives from the auth provider, so a static
 * Authorization header would silently shadow the OAuth token and every request would look unauthorized.
 */
function withoutAuthorizationHeader(headers: Record<string, string> | undefined): Record<string, string> | undefined {
  if (!headers) return undefined
  const kept = Object.entries(headers).filter(([key]) => key.trim().toLowerCase() !== 'authorization')
  if (kept.length === Object.keys(headers).length) return headers
  return Object.fromEntries(kept)
}

/** Rough token estimate: ~4 chars per token for JSON-serialized tool definitions */
export function estimateToolTokens(
  toolName: string,
  description: string | undefined,
  inputSchema: Record<string, unknown>,
): number {
  const def: LLMToolDefinition = {
    type: 'function',
    function: { name: toolName, description: description ?? '', parameters: inputSchema },
  }
  return Math.ceil(JSON.stringify(def).length / 4)
}

interface ServerEntry {
  config: McpServerConfig
  client: Client | undefined
  transport: Transport | null
  state: McpServerState
  projectWorkdir?: string | undefined
  source?: 'config' | 'apm' | undefined
}

export class McpManager {
  private servers = new Map<string, ServerEntry>()
  private projectServers = new Map<string, Map<string, ServerEntry>>()
  private onServersChanged: (() => void) | undefined
  private onToolsDiscovered: ((serverName: string, tools: CachedToolInfo[]) => void) | undefined

  constructor(options?: McpManagerOptions) {
    this.onServersChanged = options?.onServersChanged
    this.onToolsDiscovered = options?.onToolsDiscovered
  }

  private getBucket(projectWorkdir?: string, create = false): Map<string, ServerEntry> | undefined {
    if (!projectWorkdir) return this.servers
    let bucket = this.projectServers.get(projectWorkdir)
    if (!bucket && create) {
      bucket = new Map<string, ServerEntry>()
      this.projectServers.set(projectWorkdir, bucket)
    }
    return bucket
  }

  private makeState(
    entry: Pick<ServerEntry, 'config' | 'projectWorkdir' | 'source'>,
    name: string,
    status: McpServerState['status'],
    tools: McpToolInfo[],
    estimatedTokens: number,
    error?: string,
  ): McpServerState {
    return {
      name,
      config: entry.config,
      status,
      tools,
      estimatedTokens,
      ...(error !== undefined ? { error } : {}),
      ...(entry.projectWorkdir !== undefined ? { projectWorkdir: entry.projectWorkdir } : {}),
      ...(entry.source !== undefined ? { source: entry.source } : {}),
    }
  }

  async addServer(
    name: string,
    config: McpServerConfig,
    options?: { projectWorkdir?: string | undefined; source?: 'config' | 'apm' | undefined },
  ): Promise<void> {
    const bucket = this.getBucket(options?.projectWorkdir, true)!
    if (bucket.has(name)) {
      throw new Error(`MCP server '${name}' already exists`)
    }
    const base = {
      config,
      ...(options?.projectWorkdir !== undefined ? { projectWorkdir: options.projectWorkdir } : {}),
      ...(options?.source !== undefined ? { source: options.source } : {}),
    }
    const state = this.makeState(base, name, 'disconnected', [], 0)
    bucket.set(name, { ...base, client: undefined, transport: null, state })
    await this.connectServer(name, options?.projectWorkdir)
  }

  removeServer(name: string, projectWorkdir?: string): void {
    const bucket = this.getBucket(projectWorkdir)
    const entry = bucket?.get(name)
    if (entry && bucket) {
      void this.disconnectServer(name, projectWorkdir)
      bucket.delete(name)
      if (projectWorkdir && bucket.size === 0) {
        this.projectServers.delete(projectWorkdir)
      }
    }
  }

  async connectServer(name: string, projectWorkdir?: string): Promise<void> {
    const entry = this.getBucket(projectWorkdir)?.get(name)
    if (!entry) return

    let client: Client | undefined
    let transport: Transport | null = null
    try {
      await this.disconnectServer(name, projectWorkdir)

      client = new Client({ name: 'openfox-mcp', version: '2.0.0' })

      if (entry.config.transport === 'stdio') {
        if (!entry.config.command) throw new Error('command is required for stdio transport')
        const { resolveProxyEnv } = await import('../utils/proxy-env.js')
        const stdioTransport = new StdioClientTransport({
          command: entry.config.command,
          ...(entry.config.args ? { args: entry.config.args } : {}),
          env: { ...process.env, ...(await resolveProxyEnv()), ...(entry.config.env ?? {}) } as Record<string, string>,
          // Pipe stderr so it can be drained: an unread pipe deadlocks a chatty
          // server once the OS buffer fills (the child blocks on write and stops
          // answering JSON-RPC). drainStderr reads it forever, bounded in logging.
          stderr: 'pipe',
        })
        drainStderr(stdioTransport as unknown as Transport, name)
        transport = stdioTransport
      } else if (entry.config.transport === 'http') {
        if (!entry.config.url) throw new Error('url is required for http transport')
        const httpOpts: StreamableHTTPClientTransportOptions = {}
        // Stored OAuth tokens authorize the connection even when the config does not set
        // `oauth` — an APM-provided server must be signable without editing its config.
        const stored = await readMcpOAuthEntry(name, entry.config.url)
        const usesOAuth = Boolean(entry.config.oauth) || Boolean(stored?.tokens)
        const headers = usesOAuth ? withoutAuthorizationHeader(entry.config.headers) : entry.config.headers
        if (headers) {
          httpOpts.requestInit = { headers }
        }
        if (usesOAuth) {
          // A connection attempt is a probe, never an authorization: it must not touch stored
          // credentials, or it would clobber an authorization the user has pending in a browser.
          // But if tokens are already stored, the real provider must be used so they get attached.
          const clientName = entry.config.oauthClientName ?? stored?.clientName
          httpOpts.authProvider = stored?.tokens
            ? new McpOAuthProvider(name, entry.config.url, undefined, undefined, clientName)
            : McpOAuthProvider.forBackgroundProbe(name, entry.config.url, clientName)
        }
        transport = new StreamableHTTPClientTransport(new URL(entry.config.url), httpOpts) as unknown as Transport
      } else {
        throw new Error(`Unsupported transport: ${entry.config.transport}`)
      }

      if (!transport) throw new Error('Failed to create transport')

      // Intercept onmessage to remove outputSchema from tool definitions.
      // Some servers (like Stitch) include outputSchema with broken references (e.g. $defs/ScreenInstance),
      // which causes AJV validation in the MCP SDK to crash and fail to load any tools.
      let sdkOnMessage: ((message: unknown) => void) | undefined = undefined
      Object.defineProperty(transport, 'onmessage', {
        get() {
          return sdkOnMessage
        },
        set(fn) {
          sdkOnMessage = (message: unknown) => {
            const msg = message as { result?: { tools?: Array<{ outputSchema?: unknown }> } }
            if (msg && msg.result && Array.isArray(msg.result.tools)) {
              for (const tool of msg.result.tools) {
                if (tool && tool.outputSchema) {
                  delete tool.outputSchema
                }
              }
            }
            fn?.(message)
          }
        },
        configurable: true,
      })

      const connectTimeout = connectTimeoutMs(entry.config.timeout)
      await withConnectTimeout(client.connect(transport, { timeout: connectTimeout }), connectTimeout, 'MCP connect')

      const { tools: mcpTools } = await withConnectTimeout(
        client.listTools(undefined, { timeout: connectTimeout }),
        connectTimeout,
        'MCP tools/list',
      )

      const disabledSet = new Set(entry.config.disabledTools ?? [])
      const tools: McpToolInfo[] = mcpTools.map((t) => {
        const inputSchema = t.inputSchema as Record<string, unknown>
        return {
          name: t.name,
          description: t.description ?? '',
          inputSchema,
          enabled: !disabledSet.has(t.name),
          estimatedTokens: estimateToolTokens(t.name, t.description, inputSchema),
        }
      })
      const totalTokens = tools.filter((t) => t.enabled).reduce((sum, t) => sum + t.estimatedTokens, 0)

      entry.client = client
      entry.transport = transport
      entry.state = this.makeState(entry, name, 'connected', tools, totalTokens)

      // A server that dies after a successful handshake must not keep a dead client around:
      // clear it on close so tool calls fail immediately (`is not connected`) instead of
      // hanging until their timeout. disconnectServer clears entry.client first, so a
      // user-initiated disconnect does not trip this.
      const connectedClient = client
      connectedClient.onclose = () => {
        if (entry.client !== connectedClient) return
        entry.client = undefined
        entry.transport = null
        const previous = entry.state
        entry.state = this.makeState(
          entry,
          name,
          'error',
          previous.tools,
          previous.estimatedTokens,
          'Connection closed',
        )
        logger.warn('MCP server connection closed', { name })
        this.onServersChanged?.()
      }

      // Update cache with raw tool definitions (without enabled state) for global config servers
      if (!entry.projectWorkdir && entry.source !== 'apm') {
        const cachedTools: CachedToolInfo[] = tools.map((t) => ({
          name: t.name,
          ...(t.description ? { description: t.description } : {}),
          inputSchema: t.inputSchema,
          estimatedTokens: t.estimatedTokens,
        }))
        entry.config.cachedTools = cachedTools
        this.onToolsDiscovered?.(name, cachedTools)
      }

      logger.info('Connected to MCP server', { name, toolCount: tools.length })
      this.onServersChanged?.()
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      logger.error('Failed to connect MCP server', { name, error: msg })

      await closeQuietly(client, transport)
      entry.client = undefined
      entry.transport = null
      // Fall back to cached tools if available
      const cachedTools = entry.config.cachedTools
      if (cachedTools && cachedTools.length > 0) {
        const disabledSet = new Set(entry.config.disabledTools ?? [])
        const tools: McpToolInfo[] = cachedTools.map((t) => ({
          name: t.name,
          description: t.description ?? '',
          inputSchema: t.inputSchema,
          enabled: !disabledSet.has(t.name),
          estimatedTokens: t.estimatedTokens,
        }))
        const totalTokens = tools.filter((t) => t.enabled).reduce((sum, t) => sum + t.estimatedTokens, 0)
        entry.state = this.makeState(entry, name, 'error', tools, totalTokens, msg)
      } else {
        entry.state = this.makeState(entry, name, 'error', [], 0, msg)
      }
      this.onServersChanged?.()
    }
  }

  async disconnectServer(name: string, projectWorkdir?: string): Promise<void> {
    const entry = this.getBucket(projectWorkdir)?.get(name)
    if (!entry) return
    // Detach first so the client's onclose handler (which reports a dropped connection)
    // does not treat a deliberate disconnect as an unexpected error.
    const client = entry.client
    const transport = entry.transport
    entry.client = undefined
    entry.transport = null
    try {
      if (client) {
        await client.close()
      } else if (transport) {
        await closeQuietly(undefined, transport)
      }
    } catch {
      /* ignore close errors */
    }
    entry.state = this.makeState(entry, name, 'disconnected', [], 0)
  }

  async disconnectAll(): Promise<void> {
    for (const name of this.servers.keys()) {
      await this.disconnectServer(name)
    }
    for (const [workdir, bucket] of this.projectServers.entries()) {
      for (const name of bucket.keys()) {
        await this.disconnectServer(name, workdir)
      }
    }
  }

  async reconnectServer(name: string, projectWorkdir?: string): Promise<void> {
    await this.connectServer(name, projectWorkdir)
  }

  getServer(name: string, projectWorkdir?: string): McpServerState | undefined {
    if (projectWorkdir) {
      const scoped = this.projectServers.get(projectWorkdir)?.get(name)?.state
      if (scoped) return scoped
    }
    return this.servers.get(name)?.state
  }

  getAllServers(projectWorkdir?: string): McpServerState[] {
    const merged = new Map<string, McpServerState>()
    for (const [name, entry] of this.servers.entries()) {
      merged.set(name, entry.state)
    }
    if (projectWorkdir) {
      const bucket = this.projectServers.get(projectWorkdir)
      if (bucket) {
        for (const [name, entry] of bucket.entries()) {
          merged.set(name, entry.state)
        }
      }
    }
    return Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name))
  }

  getAllProjectServers(): Array<{ projectWorkdir: string; state: McpServerState }> {
    const list: Array<{ projectWorkdir: string; state: McpServerState }> = []
    for (const [projectWorkdir, bucket] of this.projectServers.entries()) {
      for (const entry of bucket.values()) {
        list.push({ projectWorkdir, state: entry.state })
      }
    }
    return list.sort(
      (a, b) => a.projectWorkdir.localeCompare(b.projectWorkdir) || a.state.name.localeCompare(b.state.name),
    )
  }

  private *iterEnabledServers(override?: { disabledServers?: string[] }): Generator<ServerEntry> {
    for (const [, entry] of this.servers) {
      if (override?.disabledServers?.includes(entry.state.name)) continue
      const serverDisabled =
        entry.config.disabled && (!override?.disabledServers || !override.disabledServers.includes(entry.state.name))
      if (serverDisabled) continue
      yield entry
    }
  }

  getToolDefinitions(override?: { disabledServers?: string[]; disabledTools?: string[] }): LLMToolDefinition[] {
    const defs: LLMToolDefinition[] = []
    for (const entry of this.iterEnabledServers(override)) {
      for (const tool of entry.state.tools) {
        if (!tool.enabled) continue
        if (override?.disabledTools?.includes(tool.name)) continue
        defs.push({
          type: 'function',
          function: {
            name: `${entry.state.name}_${tool.name}`,
            description: tool.description ?? '',
            parameters: sanitizeToolSchema(tool.inputSchema as Record<string, unknown>),
          },
        })
      }
    }
    return defs
  }

  async callTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown>,
    signal?: AbortSignal,
    projectWorkdir?: string,
  ): Promise<{ success: boolean; output?: string; error?: string }> {
    const entry =
      (projectWorkdir ? this.projectServers.get(projectWorkdir)?.get(serverName) : undefined) ??
      this.servers.get(serverName)
    if (!entry) return { success: false, error: `MCP server '${serverName}' not found` }

    if (!entry.client) return { success: false, error: `MCP server '${serverName}' is not connected` }
    if (signal?.aborted) return { success: false, error: 'Tool execution was interrupted by user' }
    const timeoutSeconds = effectiveRequestTimeoutSeconds(entry.config.timeout, args)
    const timeoutMs = timeoutSeconds * 1000
    const controller = new AbortController()
    let timer: NodeJS.Timeout | undefined
    let rejectSignal: ((reason: Error) => void) | undefined
    const signalPromise = signal
      ? new Promise<never>((_, reject) => {
          rejectSignal = reject
        })
      : undefined
    const onCallerAbort = () => {
      const reason = new Error('Tool execution was interrupted by user')
      controller.abort(reason)
      rejectSignal?.(reason)
    }
    signal?.addEventListener('abort', onCallerAbort, { once: true })
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        // Aborting makes the SDK cancel the in-flight request (cancelled notification to the
        // remote server), so a timed-out call does not leak a pending request.
        const reason = new Error(`MCP tool call timed out after ${timeoutSeconds} seconds`)
        controller.abort(reason)
        reject(reason)
      }, timeoutMs)
    })
    try {
      let result
      try {
        result = await Promise.race([
          entry.client.callTool({ name: toolName, arguments: args }, undefined, {
            timeout: timeoutMs,
            signal: controller.signal,
          }),
          timeoutPromise,
          ...(signalPromise ? [signalPromise] : []),
        ])
      } finally {
        if (timer) clearTimeout(timer)
        signal?.removeEventListener('abort', onCallerAbort)
      }
      const content = result.content as Array<{ type: string; text?: string }>
      const textParts = content.filter((c) => c.type === 'text').map((c) => c.text)
      const text = textParts.join('\n')
      if (result.isError) {
        return { success: false, error: text || 'MCP tool call failed' }
      }
      return { success: true, output: text }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async setToolEnabled(serverName: string, toolName: string, enabled: boolean, projectWorkdir?: string): Promise<void> {
    const entry =
      (projectWorkdir ? this.projectServers.get(projectWorkdir)?.get(serverName) : undefined) ??
      this.servers.get(serverName)
    if (!entry) throw new Error(`MCP server '${serverName}' not found`)
    const tool = entry.state.tools.find((t) => t.name === toolName)
    if (!tool) throw new Error(`Tool '${toolName}' not found on server '${serverName}'`)
    tool.enabled = enabled
    entry.state.estimatedTokens = entry.state.tools
      .filter((t) => t.enabled)
      .reduce((sum, t) => sum + t.estimatedTokens, 0)
    this.onServersChanged?.()
  }

  getToolFingerprint(override?: { disabledServers?: string[] }): string {
    const parts: string[] = []
    for (const entry of this.iterEnabledServers(override)) {
      for (const tool of entry.state.tools) {
        if (tool.enabled) {
          parts.push(`${entry.state.name}:${tool.name}`)
        }
      }
    }
    return parts.sort().join(',')
  }
}
