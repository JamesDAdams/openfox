/**
 * Resolved MCP config for scripts — tests.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFile, rm, stat } from 'node:fs/promises'

const { mockSessions, mockMcpManager } = vi.hoisted(() => ({
  mockSessions: vi.fn(() => ({ workdir: '/mock/project' })),
  mockMcpManager: { getAllServers: vi.fn((): unknown[] => []) },
}))

vi.mock('../db/sessions.js', () => ({
  getSession: mockSessions,
}))

vi.mock('../tools/mcp-config.js', () => ({
  getMcpManagerForTools: vi.fn(() => mockMcpManager),
}))

import { buildMcpConfigEnv, MCP_CONFIG_ENV } from './script-config.js'

const SESSION = 'session-1'

describe('buildMcpConfigEnv', () => {
  let written: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    mockMcpManager.getAllServers.mockReturnValue([
      {
        name: 'jira',
        config: { transport: 'stdio', command: 'uvx', args: ['mcp-atlassian'], env: { JIRA_API_TOKEN: 'secret' } },
      },
    ])
  })

  afterEach(async () => {
    if (written) await rm(written, { force: true })
    written = undefined
  })

  it('writes the resolved servers to a 0600 file and returns its path', async () => {
    const env = await buildMcpConfigEnv(SESSION)

    written = env[MCP_CONFIG_ENV]
    expect(written).toMatch(/mcp-configs\/session-1\.json$/)

    const doc = JSON.parse(await readFile(written!, 'utf-8'))
    expect(doc.mcpServers.jira.env.JIRA_API_TOKEN).toBe('secret')

    const mode = (await stat(written!)).mode & 0o777
    expect(mode).toBe(0o600)
  })

  it('returns nothing when the session has no MCP server', async () => {
    mockMcpManager.getAllServers.mockReturnValue([])
    expect(await buildMcpConfigEnv(SESSION)).toEqual({})
  })

  it('returns nothing when the session cannot be read', async () => {
    mockSessions.mockImplementation(() => {
      throw new Error('Database not initialized')
    })
    expect(await buildMcpConfigEnv(SESSION)).toEqual({})
  })
})
