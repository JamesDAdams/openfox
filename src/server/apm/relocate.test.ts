import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { relocateApmProjectFiles, restoreApmProjectFiles } from './relocate.js'

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'apm-relocate-test-'))
})

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
})

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function writeLockfile(deployedFiles: string[], mcpNames: string[]): Promise<void> {
  await writeFile(
    join(tempDir, 'apm.lock.yaml'),
    [
      'lockfile_version: "1"',
      'dependencies:',
      '  - repo_url: acme/skills',
      '    name: skills',
      '    deployed_files:',
      ...deployedFiles.map((file) => `      - ${file}`),
      ...(mcpNames.length > 0 ? ['mcp_servers:', ...mcpNames.map((name) => `  - ${name}`)] : []),
    ].join('\n'),
  )
}

async function writeMcp(path: string, servers: Record<string, unknown>): Promise<void> {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, JSON.stringify({ mcpServers: servers }))
}

describe('relocateApmProjectFiles', () => {
  it('moves lockfile-deployed skills and MCP servers under .openfox, leaving user files alone', async () => {
    await writeLockfile(['.agents/skills/hello/SKILL.md', '.github/agents/tester.agent.md'], ['docs'])
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'skill body')
    await mkdir(join(tempDir, '.agents', 'skills', 'mine'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'mine', 'SKILL.md'), 'mine')
    await writeMcp(join(tempDir, '.github', 'mcp.json'), { docs: { type: 'http', url: 'https://example.test/mcp' } })

    await relocateApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.openfox', 'skills', 'hello', 'SKILL.md'), 'utf-8')).toBe('skill body')
    expect(await exists(join(tempDir, '.agents', 'skills', 'hello'))).toBe(false)
    expect(await readFile(join(tempDir, '.agents', 'skills', 'mine', 'SKILL.md'), 'utf-8')).toBe('mine')
    expect(await readFile(join(tempDir, '.openfox', 'mcp.json'), 'utf-8')).toContain('docs')
    expect(await exists(join(tempDir, '.github', 'mcp.json'))).toBe(false)
  })

  it('merges MCP entries into an existing .openfox/mcp.json and keeps unrelated servers', async () => {
    await writeLockfile([], ['docs'])
    await writeMcp(join(tempDir, '.openfox', 'mcp.json'), { mine: { command: 'x' } })
    await writeMcp(join(tempDir, '.github', 'mcp.json'), { docs: { type: 'http', url: 'https://example.test/mcp' } })

    await relocateApmProjectFiles(tempDir)

    const json = JSON.parse(await readFile(join(tempDir, '.openfox', 'mcp.json'), 'utf-8')) as {
      mcpServers: Record<string, unknown>
    }
    expect(Object.keys(json.mcpServers).sort()).toEqual(['docs', 'mine'])
  })

  it('keeps the APM copy in place when a user skill already exists under .openfox', async () => {
    await writeLockfile(['.agents/skills/hello/SKILL.md'], [])
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'apm copy')
    await mkdir(join(tempDir, '.openfox', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.openfox', 'skills', 'hello', 'SKILL.md'), 'user copy')

    await relocateApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.openfox', 'skills', 'hello', 'SKILL.md'), 'utf-8')).toBe('user copy')
    expect(await readFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'utf-8')).toBe('apm copy')
  })

  it('does nothing when there is no lockfile', async () => {
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'skill body')

    await relocateApmProjectFiles(tempDir)

    expect(await exists(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'))).toBe(true)
  })
})

describe('restoreApmProjectFiles', () => {
  it('round-trips only APM-deployed files so apm uninstall finds them', async () => {
    await writeLockfile(['.agents/skills/hello/SKILL.md'], ['docs'])
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'skill body')
    await writeMcp(join(tempDir, '.github', 'mcp.json'), { docs: { type: 'http', url: 'https://example.test/mcp' } })
    await mkdir(join(tempDir, '.openfox', 'skills', 'mine'), { recursive: true })
    await writeFile(join(tempDir, '.openfox', 'skills', 'mine', 'SKILL.md'), 'mine')

    await relocateApmProjectFiles(tempDir)
    await restoreApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'utf-8')).toBe('skill body')
    expect(await exists(join(tempDir, '.openfox', 'skills', 'hello'))).toBe(false)
    expect(await readFile(join(tempDir, '.openfox', 'skills', 'mine', 'SKILL.md'), 'utf-8')).toBe('mine')
    expect(await readFile(join(tempDir, '.github', 'mcp.json'), 'utf-8')).toContain('docs')
    expect(await exists(join(tempDir, '.openfox', 'mcp.json'))).toBe(false)
  })
})
