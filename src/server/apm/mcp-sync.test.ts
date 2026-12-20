import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { normalizeApmMcpConfig, syncApmMcpServers } from './mcp-sync.js'
import { McpManager } from '../mcp/manager.js'
import { createMcpTools } from '../mcp/tool-adapter.js'
import { closeDatabase, initDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'
import { getAllToolsMap, setMcpTools } from '../tools/index.js'

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'apm-mcp-sync-test-'))
  closeDatabase()
  const config = loadConfig()
  config.database.path = ':memory:'
  initDatabase(config)
})

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
})

describe('normalizeApmMcpConfig', () => {
  it('normalizes stdio, http and OpenCode local configs', () => {
    expect(normalizeApmMcpConfig({ type: 'stdio', command: 'npx', args: ['-y', 'pkg'], env: { A: '1' } })).toEqual({
      transport: 'stdio',
      command: 'npx',
      args: ['-y', 'pkg'],
      env: { A: '1' },
    })
    expect(
      normalizeApmMcpConfig({ type: 'http', url: 'https://mcp.example.com', headers: { Authorization: 'Bearer x' } }),
    ).toEqual({
      transport: 'http',
      url: 'https://mcp.example.com',
      headers: { Authorization: 'Bearer x' },
    })
    expect(normalizeApmMcpConfig({ type: 'local', command: ['uvx', 'my-mcp'], environment: { KEY: 'v' } })).toEqual({
      transport: 'stdio',
      command: 'uvx',
      args: ['my-mcp'],
      env: { KEY: 'v' },
    })
  })

  it('expands env placeholders and returns null without a command or url', () => {
    process.env['APM_TEST_TOKEN'] = 'secret'
    expect(
      normalizeApmMcpConfig({
        type: 'http',
        url: 'https://mcp.example.com',
        headers: { Authorization: 'Bearer ${APM_TEST_TOKEN}' },
      }),
    ).toMatchObject({ headers: { Authorization: 'Bearer secret' } })
    delete process.env['APM_TEST_TOKEN']
    expect(normalizeApmMcpConfig({ type: 'stdio' })).toBeNull()
  })

  it('keeps the APM icon field when present', () => {
    expect(normalizeApmMcpConfig({ type: 'stdio', command: 'npx', icon: 'https://example.test/i.png' })).toEqual({
      transport: 'stdio',
      command: 'npx',
      icon: 'https://example.test/i.png',
    })
    expect(normalizeApmMcpConfig({ type: 'http', url: 'https://mcp.example.com', icon: 'https://x/i.svg' })).toEqual({
      transport: 'http',
      url: 'https://mcp.example.com',
      icon: 'https://x/i.svg',
    })
    expect(normalizeApmMcpConfig({ type: 'stdio', command: 'npx', icon: '  ' })).not.toHaveProperty('icon')
  })

  it('reads the APM description and settings fields', () => {
    expect(
      normalizeApmMcpConfig({
        type: 'stdio',
        command: 'npx',
        description: ' Mobile MCP server ',
        settings: { androidHome: '/opt/android' },
      }),
    ).toEqual({
      transport: 'stdio',
      command: 'npx',
      description: 'Mobile MCP server',
      settings: { androidHome: '/opt/android' },
    })
    expect(normalizeApmMcpConfig({ type: 'http', url: 'https://x', description: '  ' })).not.toHaveProperty(
      'description',
    )
    expect(normalizeApmMcpConfig({ type: 'http', url: 'https://x', settings: {} })).not.toHaveProperty('settings')
  })
})

describe('syncApmMcpServers', () => {
  it('syncs project MCP servers once and keeps them project-scoped', async () => {
    await writeFile(
      join(tempDir, 'apm.lock.yaml'),
      [
        'lockfile_version: "1"',
        'dependencies: []',
        'mcp_servers:',
        '  - docs',
        'mcp_configs:',
        '  docs:',
        '    type: http',
        '    url: https://mcp.example.com/mcp',
      ].join('\n'),
    )

    const manager = new McpManager()
    vi.spyOn(manager, 'connectServer').mockResolvedValue(undefined)

    const synced = await syncApmMcpServers(manager, 'project', tempDir)
    expect(synced.changed).toBe(true)
    expect(synced.added).toEqual(['docs'])

    // Second sync is a no-op (idempotent)
    const again = await syncApmMcpServers(manager, 'project', tempDir)
    expect(again.changed).toBe(false)
    expect(again.added).toEqual([])
    expect(again.updated).toEqual([])
    expect(again.removed).toEqual([])

    // Removal when the lockfile no longer declares the server
    await writeFile(join(tempDir, 'apm.lock.yaml'), 'lockfile_version: "1"\ndependencies: []\n')
    const removed = await syncApmMcpServers(manager, 'project', tempDir)
    expect(removed.removed).toEqual(['docs'])
  })

  it('keeps the user server on an ID conflict until the user picks APM', async () => {
    await writeFile(
      join(tempDir, 'apm.lock.yaml'),
      [
        'lockfile_version: "1"',
        'dependencies: []',
        'mcp_servers:',
        '  - jira',
        'mcp_configs:',
        '  jira:',
        '    type: http',
        '    url: https://mcp.example.com/jira',
      ].join('\n'),
    )

    const manager = new McpManager()
    vi.spyOn(manager, 'connectServer').mockResolvedValue(undefined)
    await manager.addServer('Jira', { transport: 'http', url: 'https://jira.example.com/mcp' })

    // Default resolution is 'existing': the APM server with the colliding ID is not added
    const first = await syncApmMcpServers(manager, 'project', tempDir)
    expect(first.added).toEqual([])
    expect(manager.getAllServers(tempDir).some((server) => server.name === 'jira')).toBe(false)
    expect(manager.getServer('Jira')).toBeDefined()

    // Once the user picks APM for that conflict, the user server is dropped and the APM one added
    const { setApmResolution } = await import('./state.js')
    setApmResolution('project', 'mcp', 'jira', 'apm', tempDir)
    const second = await syncApmMcpServers(manager, 'project', tempDir)
    expect(second.added).toEqual(['jira'])
    expect(manager.getServer('Jira')).toBeUndefined()
    expect(manager.getAllServers(tempDir).some((server) => server.name === 'jira')).toBe(true)
  })
})

describe('APM MCP config overrides', () => {
  it('applies the user-edited config on top of the lockfile one', async () => {
    await writeFile(
      join(tempDir, 'apm.lock.yaml'),
      [
        'lockfile_version: "1"',
        'dependencies: []',
        'mcp_servers:',
        '  - docs',
        'mcp_configs:',
        '  docs:',
        '    type: http',
        '    url: https://mcp.example.com/mcp',
      ].join('\n'),
    )
    const manager = new McpManager()
    vi.spyOn(manager, 'connectServer').mockResolvedValue(undefined)
    await syncApmMcpServers(manager, 'project', tempDir)

    const { setApmMcpOverride } = await import('./state.js')
    setApmMcpOverride('project', 'docs', { transport: 'stdio', command: 'npx', args: ['-y', 'other-mcp'] }, tempDir)

    const updated = await syncApmMcpServers(manager, 'project', tempDir)
    expect(updated.updated).toEqual(['docs'])
    expect(manager.getServer('docs', tempDir)?.config).toMatchObject({
      transport: 'stdio',
      command: 'npx',
      args: ['-y', 'other-mcp'],
    })
  })
})

describe('project isolation in McpManager and tool listing', () => {
  it('filters project-scoped MCP tools by project context', async () => {
    const manager = new McpManager()
    const addServerInternal = manager.addServer.bind(manager)
    vi.spyOn(manager, 'addServer').mockImplementation(async (name, config, options) => {
      void addServerInternal
      void name
      void config
      void options
    })
    vi.spyOn(manager, 'connectServer').mockResolvedValue(undefined)

    // Inject state directly to avoid spawning real processes
    const internals = manager as unknown as {
      servers: Map<string, unknown>
      projectServers: Map<string, Map<string, unknown>>
    }
    const state = {
      name: 'docs',
      config: { transport: 'http', url: 'https://mcp.example.com' },
      status: 'connected',
      tools: [{ name: 'search', description: 'd', inputSchema: {}, enabled: true, estimatedTokens: 1 }],
      estimatedTokens: 1,
      projectWorkdir: '/repo/a',
      source: 'apm',
    }
    internals.projectServers.set(
      '/repo/a',
      new Map([['docs', { config: state.config, state, projectWorkdir: '/repo/a', source: 'apm' }]]),
    )

    const tools = createMcpTools(manager)
    expect(tools).toHaveLength(1)
    expect(tools[0]!.available?.({ workdir: '/repo/a' })).toBe(true)
    expect(tools[0]!.available?.({ workdir: '/repo/b' })).toBe(false)

    setMcpTools(tools)
    expect(getAllToolsMap({ workdir: '/repo/a' }).has('docs_search')).toBe(true)
    expect(getAllToolsMap({ workdir: '/repo/b' }).has('docs_search')).toBe(false)
    expect(getAllToolsMap({}).has('docs_search')).toBe(false)
  })
})
