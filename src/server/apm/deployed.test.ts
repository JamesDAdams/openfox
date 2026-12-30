import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

vi.mock('../db/settings.js', () => {
  const store = new Map<string, string>()
  return {
    getSetting: (key: string) => store.get(key) ?? null,
    setSetting: (key: string, value: string) => {
      store.set(key, value)
    },
    deleteSetting: (key: string) => {
      store.delete(key)
    },
    getAllSettings: () => Object.fromEntries(store),
    SETTINGS_KEYS: {},
    __store: store,
  }
})

import { readApmDeployedIds } from './deployed.js'
import { loadAllSkills } from '../skills/registry.js'
import { loadProjectAgents, saveAgent } from '../agents/registry.js'
import { loadAllCommands } from '../commands/registry.js'
import { loadAllScripts } from '../scripts/registry.js'

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'apm-deployed-test-'))
})

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
})

async function writeLockfile(root: string, deployedFiles: string[]): Promise<void> {
  await mkdir(root, { recursive: true })
  const lines = [
    'lockfile_version: "1"',
    'dependencies:',
    '  - repo_url: acme/skills',
    '    name: skills',
    '    deployed_files:',
    ...deployedFiles.map((file) => `      - ${file}`),
  ]
  await writeFile(join(root, 'apm.lock.yaml'), lines.join('\n'))
}

async function writeSkill(dir: string, id: string): Promise<void> {
  const packageDir = join(dir, id)
  await mkdir(packageDir, { recursive: true })
  await writeFile(join(packageDir, 'SKILL.md'), `---\nname: ${id}\ndescription: ${id} skill\n---\n\nPrompt ${id}.\n`)
}

async function writeAgent(dir: string, file: string, name: string, id = name): Promise<void> {
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, file),
    `---\nid: ${id}\nname: ${name}\ndescription: ${name} agent\ntools: [read_file]\n---\n\nPrompt ${name}.\n`,
  )
}

describe('readApmDeployedIds', () => {
  it('extracts skill and agent ids from the project lockfile', async () => {
    const before = await readApmDeployedIds({ workdir: tempDir })
    expect(before.skills.size).toBe(0)

    await writeLockfile(tempDir, [
      '.agents/skills/review/SKILL.md',
      '.github/agents/auditor.agent.md',
      '.claude/agents/tester.md',
    ])
    const ids = await readApmDeployedIds({ workdir: tempDir })

    expect(Array.from(ids.skills)).toEqual(['review'])
    expect(Array.from(ids.agents).sort()).toEqual(['auditor', 'tester'])
  })
})

describe('APM origin tagging', () => {
  it('tags skills deployed by APM wherever OpenFox loads them, leaving hand-written ones untagged', async () => {
    const configDir = join(tempDir, 'config')
    const projectDir = join(tempDir, 'project')
    // APM deploys to .agents/skills, OpenFox serves them from .openfox/skills too
    await writeLockfile(projectDir, ['.agents/skills/from-apm/SKILL.md'])
    await writeSkill(join(projectDir, '.agents', 'skills'), 'from-apm')
    await writeSkill(join(projectDir, '.openfox', 'skills'), 'hand-written')

    const skills = await loadAllSkills(configDir, projectDir, { homeDir: join(tempDir, 'home') })
    const byId = new Map(skills.map((skill) => [skill.metadata.id, skill]))

    expect(byId.get('from-apm')?.apm).toBe(true)
    expect(byId.get('hand-written')?.apm).toBeUndefined()
  })

  it('tags agents and sub-agents deployed by APM', async () => {
    const projectDir = join(tempDir, 'project')
    await writeLockfile(projectDir, [
      '.github/agents/auditor.agent.md',
      '.claude/agents/helper.md',
      '.github/agents/tester.agent.md',
    ])
    await writeAgent(join(projectDir, '.github', 'agents'), 'auditor.agent.md', 'auditor')
    await writeAgent(join(projectDir, '.claude', 'agents'), 'helper.md', 'helper')
    await writeAgent(join(projectDir, '.openfox', 'agents'), 'tester.agent.md', 'tester')

    const agents = await loadProjectAgents(projectDir)
    const byId = new Map(agents.map((agent) => [agent.metadata.id, agent]))

    expect(byId.get('auditor')?.metadata.apm).toBe(true)
    expect(byId.get('helper')?.metadata.apm).toBe(true)
    expect(byId.get('tester')?.metadata.apm).toBe(true)
  })

  it('does not persist the derived apm flag when saving an agent', async () => {
    const configDir = join(tempDir, 'config')
    await saveAgent(configDir, {
      metadata: {
        id: 'auditor',
        name: 'auditor',
        description: 'auditor agent',
        subagent: false,
        allowedTools: ['read_file'],
        apm: true,
      },
      prompt: 'Prompt auditor.',
    })

    const raw = await readFile(join(configDir, 'agents', 'auditor.agent.md'), 'utf-8')
    expect(raw).not.toContain('apm:')
  })

  it('tags commands deployed by APM, in prompt or command folders', async () => {
    const configDir = join(tempDir, 'config')
    const projectDir = join(tempDir, 'project')
    await writeLockfile(projectDir, ['.github/prompts/git-status-all.prompt.md'])
    await mkdir(join(projectDir, '.openfox', 'commands'), { recursive: true })
    await writeFile(
      join(projectDir, '.openfox', 'commands', 'git-status-all.command.md'),
      '---\nid: git-status-all\nname: Git Status All\n---\n\nRun git status.\n',
    )
    await writeFile(
      join(projectDir, '.openfox', 'commands', 'hand-written.command.md'),
      '---\nid: hand-written\nname: Hand written\n---\n\nMine.\n',
    )

    const commands = await loadAllCommands(configDir, projectDir)
    const byId = new Map(commands.map((command) => [command.metadata.id, command]))

    expect(byId.get('git-status-all')?.metadata.apm).toBe(true)
    expect(byId.get('hand-written')?.metadata.apm).toBeUndefined()
  })

  it('tags scripts deployed by APM', async () => {
    const configDir = join(tempDir, 'config')
    const projectDir = join(tempDir, 'project')
    await writeLockfile(projectDir, ['.openfox/scripts/jira-setup.script.md'])
    await mkdir(join(projectDir, '.openfox', 'scripts'), { recursive: true })
    await writeFile(
      join(projectDir, '.openfox', 'scripts', 'jira-setup.script.md'),
      '---\nid: jira-setup\nname: Jira setup\n---\necho jira\n',
    )
    await writeFile(
      join(projectDir, '.openfox', 'scripts', 'mine.script.md'),
      '---\nid: mine\nname: Mine\n---\necho mine\n',
    )

    const scripts = await loadAllScripts(configDir, projectDir)
    const byId = new Map(scripts.map((script) => [script.metadata.id, script]))

    expect(byId.get('jira-setup')?.metadata.apm).toBe(true)
    expect(byId.get('mine')?.metadata.apm).toBeUndefined()
  })
})

describe('ID conflicts keep one side', () => {
  it('keeps the existing skill by default, then the APM one when the user chooses it', async () => {
    const configDir = join(tempDir, 'config')
    const projectDir = join(tempDir, 'project')
    await writeLockfile(projectDir, ['.agents/skills/GTEC-Testing/SKILL.md'])
    await writeSkill(join(projectDir, '.agents', 'skills'), 'GTEC-Testing')
    await writeSkill(join(projectDir, '.openfox', 'skills'), 'gtec-testing')

    const before = await loadAllSkills(configDir, projectDir, { homeDir: join(tempDir, 'home') })
    const beforeIds = before.map((skill) => skill.metadata.id).filter((id) => /gtec-?testing/i.test(id))
    expect(beforeIds).toEqual(['gtec-testing'])

    const { setApmResolution } = await import('./state.js')
    setApmResolution('project', 'skill', 'GTEC-Testing', 'apm', projectDir)

    const after = await loadAllSkills(configDir, projectDir, { homeDir: join(tempDir, 'home') })
    const afterIds = after.map((skill) => skill.metadata.id).filter((id) => /gtec-?testing/i.test(id))
    expect(afterIds).toEqual(['GTEC-Testing'])
    expect(after.find((skill) => skill.metadata.id === 'GTEC-Testing')?.apm).toBe(true)
  })

  it('resolves an exact same-ID conflict between an APM agent and a user agent', async () => {
    const projectDir = join(tempDir, 'project')
    await writeLockfile(projectDir, ['.github/agents/auditor.agent.md'])
    await writeAgent(join(projectDir, '.github', 'agents'), 'auditor.agent.md', 'auditor')
    await writeAgent(join(projectDir, '.openfox', 'agents'), 'auditor.agent.md', 'auditor')

    const before = await loadProjectAgents(projectDir)
    expect(before.map((agent) => agent.metadata.id)).toEqual(['auditor'])
    expect(before[0]?.sourcePath).toContain('.openfox/agents')

    const { setApmResolution } = await import('./state.js')
    setApmResolution('project', 'agent', 'auditor', 'apm', projectDir)

    const after = await loadProjectAgents(projectDir)
    expect(after[0]?.sourcePath).toContain('.github/agents')
    expect(after[0]?.metadata.apm).toBe(true)
  })
})

describe('APM skill grouping', () => {
  it('groups APM skills sharing a name prefix, leaves singles and non-APM alone', async () => {
    const { assignApmGroups } = await import('../skills/registry.js')
    const skill = (id: string, apm?: boolean) => ({
      metadata: { id, name: id, description: 'd', version: '1' },
      prompt: 'p',
      ...(apm ? { apm } : {}),
    })
    const grouped = assignApmGroups([
      skill('gtec-testing', true),
      skill('gtec-data-access', true),
      skill('figma-inspector', true),
      skill('hand-written', false),
      skill('hand-written-two', false),
    ])
    const byId = new Map(grouped.map((s) => [s.metadata.id, s]))
    expect(byId.get('gtec-testing')?.metadata.group).toBe('gtec')
    expect(byId.get('gtec-data-access')?.metadata.group).toBe('gtec')
    expect(byId.get('figma-inspector')?.metadata.group).toBeUndefined()
    expect(byId.get('hand-written')?.metadata.group).toBeUndefined()
  })

  it('keeps an existing group', async () => {
    const { assignApmGroups } = await import('../skills/registry.js')
    const grouped = assignApmGroups([
      { metadata: { id: 'gtec-a', name: 'a', description: 'd', version: '1', group: 'GTEC' }, prompt: 'p', apm: true },
      { metadata: { id: 'gtec-b', name: 'b', description: 'd', version: '1' }, prompt: 'p', apm: true },
    ])
    // The explicitly grouped skill is untouched; the leftover single needs no group.
    expect(grouped[0]?.metadata.group).toBe('GTEC')
    expect(grouped[1]?.metadata.group).toBeUndefined()
  })
})
