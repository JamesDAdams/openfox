import { describe, expect, it, vi, beforeEach } from 'vitest'
import { McpManager } from './manager.js'
import { applyMcpServerUpdate } from './update-server.js'
import type { McpServerConfig } from './types.js'

vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: vi.fn(function () {
    return {
      connect: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      listTools: vi.fn().mockResolvedValue({
        tools: [
          {
            name: 'get_weather',
            description: 'Get weather',
            inputSchema: { type: 'object', properties: { location: { type: 'string' } } },
          },
          {
            name: 'write_file',
            description: 'Write file',
            inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
          },
        ],
      }),
      callTool: vi.fn().mockResolvedValue({ content: [{ type: 'text', text: 'ok' }], isError: false }),
    }
  }),
}))

vi.mock('@modelcontextprotocol/sdk/client/stdio.js', () => ({
  StdioClientTransport: vi.fn(function () {
    return {
      start: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    }
  }),
}))

vi.mock('@modelcontextprotocol/sdk/client/streamableHttp.js', () => ({
  StreamableHTTPClientTransport: vi.fn(function () {
    return {
      start: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
    }
  }),
}))

const defaultCfg: McpServerConfig = { transport: 'stdio', command: 'node' }

describe('applyMcpServerUpdate server isolation', () => {
  let manager: McpManager
  let savedCfg: McpServerConfig | undefined
  const save = vi.fn(async (cfg: McpServerConfig) => {
    savedCfg = cfg
  })

  beforeEach(async () => {
    savedCfg = undefined
    manager = new McpManager()
    await manager.addServer('alpha', defaultCfg)
    await manager.addServer('beta', defaultCfg)
  })

  it('both servers should be connected after setup', () => {
    const alpha = manager.getServer('alpha')!
    const beta = manager.getServer('beta')!
    // Debug: if beta has an error, its .error field contains the error message
    expect(beta.status).toBe('connected')
    // This assertion will show the error message when it fails
    expect(alpha.status).toBe('connected')
    expect(alpha.tools).toHaveLength(2)
    expect(beta.tools).toHaveLength(2)
  })

  it('should toggle alpha disabled without affecting beta', async () => {
    const existing = manager.getServer('alpha')!

    const { error } = await applyMcpServerUpdate({
      name: 'alpha',
      patch: { disabled: true },
      existing,
      persistedCfg: defaultCfg,
      mcpManager: manager,
      save,
    })

    expect(error).toBeUndefined()

    const alpha = manager.getServer('alpha')!
    const beta = manager.getServer('beta')!
    // alpha is still connected (disabled only affects visibility)
    expect(alpha.status).toBe('connected')
    expect(alpha.config.disabled).toBe(true)
    expect(alpha.tools.length).toBeGreaterThan(0)
    expect(beta.status).toBe('connected')
    expect(beta.tools).toHaveLength(2)
  })

  it('should re-enable alpha without affecting beta', async () => {
    const existing = manager.getServer('alpha')!
    await applyMcpServerUpdate({
      name: 'alpha',
      patch: { disabled: true },
      existing,
      persistedCfg: defaultCfg,
      mcpManager: manager,
      save,
    })

    const existingAfter = manager.getServer('alpha')!
    await applyMcpServerUpdate({
      name: 'alpha',
      patch: { disabled: false },
      existing: existingAfter,
      persistedCfg: savedCfg,
      mcpManager: manager,
      save,
    })

    const alpha = manager.getServer('alpha')!
    const beta = manager.getServer('beta')!
    expect(alpha.status).toBe('connected')
    expect(alpha.tools).toHaveLength(2)
    expect(beta.status).toBe('connected')
    expect(beta.tools).toHaveLength(2)
  })

  it('should not affect beta after patch with no disabled field', async () => {
    const existing = manager.getServer('alpha')!

    const { error } = await applyMcpServerUpdate({
      name: 'alpha',
      patch: {},
      existing,
      persistedCfg: defaultCfg,
      mcpManager: manager,
      save,
    })

    expect(error).toBeUndefined()

    const alpha = manager.getServer('alpha')!
    const beta = manager.getServer('beta')!
    expect(alpha.status).toBe('connected')
    expect(alpha.tools).toHaveLength(2)
    expect(beta.status).toBe('connected')
    expect(beta.tools).toHaveLength(2)
  })
})

describe('applyMcpServerUpdate oauth patch semantics', () => {
  let manager: McpManager
  let savedCfg: McpServerConfig | undefined
  const save = vi.fn(async (cfg: McpServerConfig) => {
    savedCfg = cfg
  })
  const oauthHttpCfg: McpServerConfig = { transport: 'http', url: 'https://mcp.example.com/mcp', oauth: true }

  beforeEach(async () => {
    savedCfg = undefined
    manager = new McpManager()
    await manager.addServer('srv', oauthHttpCfg)
  })

  it('keeps oauth: true when the patch does not mention oauth', async () => {
    const existing = manager.getServer('srv')!

    const { serverCfg, error } = await applyMcpServerUpdate({
      name: 'srv',
      patch: { timeout: 30 },
      existing,
      persistedCfg: oauthHttpCfg,
      mcpManager: manager,
      save,
    })

    expect(error).toBeUndefined()
    expect(serverCfg.oauth).toBe(true)
    expect(savedCfg?.oauth).toBe(true)
  })

  it('drops the oauth key entirely when the patch sets oauth: false (absent = disabled)', async () => {
    const existing = manager.getServer('srv')!

    const { serverCfg, error } = await applyMcpServerUpdate({
      name: 'srv',
      patch: { oauth: false },
      existing,
      persistedCfg: oauthHttpCfg,
      mcpManager: manager,
      save,
    })

    expect(error).toBeUndefined()
    expect(serverCfg).not.toHaveProperty('oauth')
    expect(savedCfg).not.toHaveProperty('oauth')
  })

  it('drops oauth, like url and headers, when switching transport from http to stdio', async () => {
    const existing = manager.getServer('srv')!

    const { serverCfg, error } = await applyMcpServerUpdate({
      name: 'srv',
      patch: { transport: 'stdio', command: 'node' },
      existing,
      persistedCfg: oauthHttpCfg,
      mcpManager: manager,
      save,
    })

    expect(error).toBeUndefined()
    expect(serverCfg).not.toHaveProperty('oauth')
    expect(serverCfg).not.toHaveProperty('url')
    expect(serverCfg).not.toHaveProperty('headers')
    expect(savedCfg).not.toHaveProperty('oauth')
  })

  it('keeps the configured oauth client name when the patch does not mention it', async () => {
    const namedCfg: McpServerConfig = { ...oauthHttpCfg, oauthClientName: 'Claude Code' }
    const namedManager = new McpManager()
    await namedManager.addServer('srv', namedCfg)

    const { serverCfg, error } = await applyMcpServerUpdate({
      name: 'srv',
      patch: { timeout: 30 },
      existing: namedManager.getServer('srv')!,
      persistedCfg: namedCfg,
      mcpManager: namedManager,
      save,
    })

    expect(error).toBeUndefined()
    expect(serverCfg.oauthClientName).toBe('Claude Code')
    expect(savedCfg?.oauthClientName).toBe('Claude Code')
  })

  it('replaces the oauth client name when the patch provides one', async () => {
    const existing = manager.getServer('srv')!

    const { serverCfg, error } = await applyMcpServerUpdate({
      name: 'srv',
      patch: { oauthClientName: 'Claude Code' },
      existing,
      persistedCfg: oauthHttpCfg,
      mcpManager: manager,
      save,
    })

    expect(error).toBeUndefined()
    expect(serverCfg.oauthClientName).toBe('Claude Code')
  })

  it('drops the oauth client name when switching transport, like oauth itself', async () => {
    const namedCfg: McpServerConfig = { ...oauthHttpCfg, oauthClientName: 'Claude Code' }
    const namedManager = new McpManager()
    await namedManager.addServer('srv', namedCfg)

    const { serverCfg, error } = await applyMcpServerUpdate({
      name: 'srv',
      patch: { transport: 'stdio', command: 'node' },
      existing: namedManager.getServer('srv')!,
      persistedCfg: namedCfg,
      mcpManager: namedManager,
      save,
    })

    expect(error).toBeUndefined()
    expect(serverCfg).not.toHaveProperty('oauthClientName')
  })

  it('keeps an existing icon when the patch does not mention it, and updates it when set', async () => {
    const iconCfg: McpServerConfig = { transport: 'stdio', command: 'node', icon: 'https://example.test/old.png' }
    const iconManager = new McpManager()
    await iconManager.addServer('srv', iconCfg)

    const kept = await applyMcpServerUpdate({
      name: 'srv',
      patch: { timeout: 30 },
      existing: iconManager.getServer('srv')!,
      persistedCfg: iconCfg,
      mcpManager: iconManager,
      save,
    })
    expect(kept.error).toBeUndefined()
    expect(kept.serverCfg.icon).toBe('https://example.test/old.png')

    const updated = await applyMcpServerUpdate({
      name: 'srv',
      patch: { icon: 'https://example.test/new.png' },
      existing: iconManager.getServer('srv')!,
      persistedCfg: iconCfg,
      mcpManager: iconManager,
      save,
    })
    expect(updated.error).toBeUndefined()
    expect(updated.serverCfg.icon).toBe('https://example.test/new.png')
  })

  it('keeps the APM source across an update, so the server is not mistaken for a user server', async () => {
    const apmManager = new McpManager()
    await apmManager.addServer(
      'figma',
      { transport: 'stdio', command: 'node' },
      { projectWorkdir: '/proj', source: 'apm' },
    )

    const { error } = await applyMcpServerUpdate({
      name: 'figma',
      patch: { disabled: true },
      existing: apmManager.getServer('figma', '/proj')!,
      persistedCfg: undefined,
      mcpManager: apmManager,
      save,
      projectWorkdir: '/proj',
    })

    expect(error).toBeUndefined()
    const after = apmManager.getServer('figma', '/proj')!
    expect(after.source).toBe('apm')
    expect(after.projectWorkdir).toBe('/proj')
    expect(after.config.disabled).toBe(true)
  })

  it('applies a disabledTools list to the rebuilt server config', async () => {
    const dtManager = new McpManager()
    await dtManager.addServer('srv', defaultCfg)

    const { error, serverCfg } = await applyMcpServerUpdate({
      name: 'srv',
      patch: { disabledTools: ['get_weather', 'write_file'] },
      existing: dtManager.getServer('srv')!,
      persistedCfg: defaultCfg,
      mcpManager: dtManager,
      save,
    })

    expect(error).toBeUndefined()
    expect(serverCfg.disabledTools).toEqual(['get_weather', 'write_file'])
    const after = dtManager.getServer('srv')!
    expect(after.tools.every((tool) => !tool.enabled)).toBe(true)
    expect(after.estimatedTokens).toBe(0)
  })
})
