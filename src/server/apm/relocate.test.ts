import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { cleanupApmHarnessArtifacts, relocateApmProjectFiles, restoreApmProjectFiles } from './relocate.js'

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

  it('does not overwrite a fresh APM deployment with the stale relocated mirror', async () => {
    await writeLockfile(['.agents/skills/hello/SKILL.md'], [])
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'v1')

    await relocateApmProjectFiles(tempDir)
    // APM updates the package: a fresh deployment lands at the original path.
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'v2')

    await restoreApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'utf-8')).toBe('v2')
    expect(await exists(join(tempDir, '.openfox', 'skills', 'hello'))).toBe(false)
  })

  it('refreshes an untouched mirror when APM re-deploys after an update', async () => {
    await writeLockfile(['.agents/skills/hello/SKILL.md'], [])
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'v1')

    await relocateApmProjectFiles(tempDir)
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'v2')

    await relocateApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.openfox', 'skills', 'hello', 'SKILL.md'), 'utf-8')).toBe('v2')
    expect(await exists(join(tempDir, '.agents', 'skills', 'hello'))).toBe(false)
  })

  it('keeps a mirror the user edited when APM re-deploys after an update', async () => {
    await writeLockfile(['.agents/skills/hello/SKILL.md'], [])
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'v1')

    await relocateApmProjectFiles(tempDir)
    await writeFile(join(tempDir, '.openfox', 'skills', 'hello', 'SKILL.md'), 'user edit')
    await mkdir(join(tempDir, '.agents', 'skills', 'hello'), { recursive: true })
    await writeFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'v2')

    await relocateApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.openfox', 'skills', 'hello', 'SKILL.md'), 'utf-8')).toBe('user edit')
    expect(await readFile(join(tempDir, '.agents', 'skills', 'hello', 'SKILL.md'), 'utf-8')).toBe('v2')
  })
  it('restores each MCP server to the file APM wrote it to (no .github/mcp.json created)', async () => {
    await writeLockfile([], ['docs'])
    await writeMcp(join(tempDir, '.mcp.json'), { docs: { type: 'http', url: 'https://example.test/mcp' } })

    await relocateApmProjectFiles(tempDir)
    expect(await exists(join(tempDir, '.mcp.json'))).toBe(false)
    expect(await exists(join(tempDir, '.github', 'mcp.json'))).toBe(false)

    await restoreApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.mcp.json'), 'utf-8')).toContain('docs')
    expect(await exists(join(tempDir, '.github', 'mcp.json'))).toBe(false)
  })

  it('recreates pruned harness folders on restore so APM still detects every target', async () => {
    await writeLockfile([], ['docs'])
    await writeMcp(join(tempDir, '.github', 'mcp.json'), { docs: { type: 'http', url: 'https://example.test/mcp' } })
    await writeMcp(join(tempDir, '.mcp.json'), { docs: { type: 'http', url: 'https://example.test/mcp' } })

    await relocateApmProjectFiles(tempDir)
    expect(await exists(join(tempDir, '.github'))).toBe(false)
    expect(await exists(join(tempDir, '.mcp.json'))).toBe(false)

    await restoreApmProjectFiles(tempDir)

    expect(await exists(join(tempDir, '.github', 'mcp.json'))).toBe(true)
    expect(await exists(join(tempDir, '.mcp.json'))).toBe(true)
  })

  it('removes empty harness folders and empty mcp.json left behind by APM', async () => {
    await writeLockfile([], [])
    await mkdir(join(tempDir, '.github', 'agents'), { recursive: true })
    await mkdir(join(tempDir, '.agents', 'skills'), { recursive: true })
    await writeMcp(join(tempDir, '.github', 'mcp.json'), {})

    await cleanupApmHarnessArtifacts(tempDir)

    expect(await exists(join(tempDir, '.github'))).toBe(false)
    expect(await exists(join(tempDir, '.agents'))).toBe(false)
  })

  it('keeps non-empty harness folders and mcp.json with servers', async () => {
    await writeLockfile([], [])
    await mkdir(join(tempDir, '.github'), { recursive: true })
    await writeFile(join(tempDir, '.github', 'copilot-instructions.md'), 'user instructions')
    await writeMcp(join(tempDir, '.github', 'mcp.json'), { mine: { command: 'x' } })

    await cleanupApmHarnessArtifacts(tempDir)

    expect(await exists(join(tempDir, '.github', 'copilot-instructions.md'))).toBe(true)
    expect(await exists(join(tempDir, '.github', 'mcp.json'))).toBe(true)
  })
})

describe('relocateApmProjectFiles — deployed agents', () => {
  async function writeAgentFile(path: string, body: string): Promise<void> {
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, body)
  }

  it('moves APM agents from .github/.claude/.opencode into .openfox/agents and parks duplicates', async () => {
    await writeLockfile(
      ['.github/agents/tester.agent.md', '.claude/agents/tester.md', '.opencode/agents/tester.md'],
      [],
    )
    await writeAgentFile(join(tempDir, '.github', 'agents', 'tester.agent.md'), 'github copy')
    await writeAgentFile(join(tempDir, '.claude', 'agents', 'tester.md'), 'claude copy')
    await writeAgentFile(join(tempDir, '.opencode', 'agents', 'tester.md'), 'opencode copy')

    await relocateApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.openfox', 'agents', 'tester.agent.md'), 'utf-8')).toBe('github copy')
    expect(await exists(join(tempDir, '.github', 'agents', 'tester.agent.md'))).toBe(false)
    expect(await exists(join(tempDir, '.claude', 'agents', 'tester.md'))).toBe(false)
    expect(await exists(join(tempDir, '.opencode', 'agents', 'tester.md'))).toBe(false)
    // Extra harness copies are parked outside agents/ so they are not re-discovered.
    expect(await exists(join(tempDir, '.openfox', '.apm-duplicates'))).toBe(true)

    await restoreApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.github', 'agents', 'tester.agent.md'), 'utf-8')).toBe('github copy')
    expect(await readFile(join(tempDir, '.claude', 'agents', 'tester.md'), 'utf-8')).toBe('claude copy')
    expect(await readFile(join(tempDir, '.opencode', 'agents', 'tester.md'), 'utf-8')).toBe('opencode copy')
    expect(await exists(join(tempDir, '.openfox', 'agents', 'tester.agent.md'))).toBe(false)
    expect(await exists(join(tempDir, '.openfox', '.apm-duplicates'))).toBe(false)
  })

  it('leaves a user-authored .openfox agent untouched and still sweeps the APM harness copy out of .github', async () => {
    await writeLockfile(['.github/agents/tester.agent.md'], [])
    await writeAgentFile(join(tempDir, '.openfox', 'agents', 'tester.agent.md'), 'user agent')
    await writeAgentFile(join(tempDir, '.github', 'agents', 'tester.agent.md'), 'apm agent')

    await relocateApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.openfox', 'agents', 'tester.agent.md'), 'utf-8')).toBe('user agent')
    expect(await exists(join(tempDir, '.github', 'agents', 'tester.agent.md'))).toBe(false)
    expect(await exists(join(tempDir, '.openfox', '.apm-duplicates'))).toBe(true)

    await restoreApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.github', 'agents', 'tester.agent.md'), 'utf-8')).toBe('apm agent')
    expect(await readFile(join(tempDir, '.openfox', 'agents', 'tester.agent.md'), 'utf-8')).toBe('user agent')
  })

  it('refreshes an untouched agent mirror after an APM update', async () => {
    await writeLockfile(['.github/agents/tester.agent.md'], [])
    await writeAgentFile(join(tempDir, '.github', 'agents', 'tester.agent.md'), 'v1')

    await relocateApmProjectFiles(tempDir)
    await writeAgentFile(join(tempDir, '.github', 'agents', 'tester.agent.md'), 'v2')
    await relocateApmProjectFiles(tempDir)

    expect(await readFile(join(tempDir, '.openfox', 'agents', 'tester.agent.md'), 'utf-8')).toBe('v2')
    expect(await exists(join(tempDir, '.github', 'agents', 'tester.agent.md'))).toBe(false)
  })
})
