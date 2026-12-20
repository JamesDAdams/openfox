import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { McpManager } from './manager.js'
import {
  getProjectMcpConfigPath,
  readProjectMcpServers,
  setProjectMcpServerInFile,
  syncProjectMcpServers,
} from './project-config.js'

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'project-mcp-config-test-'))
})

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
})

async function writeProjectMcpFile(servers: Record<string, unknown>): Promise<void> {
  const path = getProjectMcpConfigPath(tempDir)
  await mkdir(join(tempDir, '.openfox'), { recursive: true })
  await writeFile(path, JSON.stringify({ mcpServers: servers }, null, 2), 'utf-8')
}

describe('project MCP config file', () => {
  it('reads and normalizes .openfox/mcp.json servers', async () => {
    await writeProjectMcpFile({
      'home-assistant': {
        command: 'uvx',
        args: ['hass-mcp'],
        env: { HA_URL: 'https://ha.example.test/', HA_TOKEN: 'secret' },
      },
    })

    const servers = await readProjectMcpServers(tempDir)
    expect(servers['home-assistant']).toEqual({
      transport: 'stdio',
      command: 'uvx',
      args: ['hass-mcp'],
      env: { HA_URL: 'https://ha.example.test/', HA_TOKEN: 'secret' },
    })
  })

  it('writes one server while preserving unrelated entries in the file', async () => {
    await writeProjectMcpFile({ mine: { command: 'node', args: ['server.js'] } })

    await setProjectMcpServerInFile(tempDir, 'docs', {
      transport: 'http',
      url: 'https://mcp.example.test/mcp',
    })

    const raw = JSON.parse(await readFile(getProjectMcpConfigPath(tempDir), 'utf-8')) as {
      mcpServers: Record<string, unknown>
    }
    expect(raw.mcpServers['mine']).toEqual({ command: 'node', args: ['server.js'] })
    expect(raw.mcpServers['docs']).toEqual({ type: 'http', url: 'https://mcp.example.test/mcp' })

    await setProjectMcpServerInFile(tempDir, 'docs', null)
    const after = JSON.parse(await readFile(getProjectMcpConfigPath(tempDir), 'utf-8')) as {
      mcpServers: Record<string, unknown>
    }
    expect(after.mcpServers).toEqual({ mine: { command: 'node', args: ['server.js'] } })
  })
})

describe('syncProjectMcpServers', () => {
  it('registers file-declared servers as project-scoped user servers and removes them when deleted', async () => {
    await writeProjectMcpFile({
      'home-assistant': { command: 'uvx', args: ['hass-mcp'] },
    })
    const manager = new McpManager()
    vi.spyOn(manager, 'connectServer').mockResolvedValue(undefined)

    const synced = await syncProjectMcpServers(manager, tempDir)
    expect(synced).toMatchObject({ added: ['home-assistant'], updated: [], removed: [], changed: true })

    const state = manager.getServer('home-assistant', tempDir)
    expect(state?.projectWorkdir).toBe(tempDir)
    expect(state?.source).toBe('config')

    // Not exposed globally, only from its project scope
    expect(manager.getServer('home-assistant', '/other/project')).toBeUndefined()

    const again = await syncProjectMcpServers(manager, tempDir)
    expect(again.changed).toBe(false)

    await writeProjectMcpFile({})
    const removed = await syncProjectMcpServers(manager, tempDir)
    expect(removed.removed).toEqual(['home-assistant'])
    expect(manager.getServer('home-assistant', tempDir)).toBeUndefined()
  })

  it('updates a server whose config changed in the file', async () => {
    await writeProjectMcpFile({ docs: { command: 'node', args: ['a.js'] } })
    const manager = new McpManager()
    vi.spyOn(manager, 'connectServer').mockResolvedValue(undefined)
    await syncProjectMcpServers(manager, tempDir)

    await writeProjectMcpFile({ docs: { command: 'node', args: ['b.js'] } })
    const updated = await syncProjectMcpServers(manager, tempDir)
    expect(updated.updated).toEqual(['docs'])
    expect(manager.getServer('docs', tempDir)?.config.args).toEqual(['b.js'])
  })

  it('leaves APM-managed names to the APM sync', async () => {
    await writeProjectMcpFile({ docs: { command: 'node', args: ['user.js'] } })
    const { setApmMcpOverride } = await import('../apm/state.js')
    void setApmMcpOverride
    await writeFile(
      join(tempDir, 'apm.lock.yaml'),
      ['lockfile_version: "1"', 'dependencies: []', 'mcp_servers:', '  - docs'].join('\n'),
    )

    const manager = new McpManager()
    vi.spyOn(manager, 'connectServer').mockResolvedValue(undefined)
    await manager.addServer(
      'docs',
      { transport: 'stdio', command: 'apm-cmd' },
      { projectWorkdir: tempDir, source: 'apm' },
    )

    const synced = await syncProjectMcpServers(manager, tempDir)
    expect(synced.changed).toBe(false)
    expect(manager.getServer('docs', tempDir)?.source).toBe('apm')
  })
})
