import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

import { normalizeApmId } from '../../shared/apm.js'
import { readApmResolutionMap, resolutionKey, resolveApmItems } from './resolve.js'
import { setApmResolution } from './state.js'

const mockStore = ((await import('../db/settings.js')) as unknown as { __store: Map<string, string> }).__store

beforeEach(() => {
  mockStore?.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('disabled APM items', () => {
  it('keeps a disabled APM item out of the loaded list, but leaves user items alone', async () => {
    const { listApmDisabled, setApmItemDisabled } = await import('./state.js')
    setApmItemDisabled('project', 'skill', 'review', true, '/repo')
    expect(listApmDisabled('project', '/repo')).toEqual(['skill.review'])
    setApmItemDisabled('project', 'skill', 'review', false, '/repo')
    expect(listApmDisabled('project', '/repo')).toEqual([])
  })

  it('merges global and project disabled keys', async () => {
    const { readApmDisabledSet } = await import('./resolve.js')
    const { setApmItemDisabled } = await import('./state.js')
    setApmItemDisabled('global', 'agent', 'auditor', true)
    setApmItemDisabled('project', 'mcp', 'docs', true, '/repo')
    expect(Array.from(readApmDisabledSet('/repo')).sort()).toEqual(['agent.auditor', 'mcp.docs'])
  })
})

describe('normalizeApmId', () => {
  it('ignores case and separators so Jira and jira are the same ID', () => {
    expect(normalizeApmId('Jira')).toBe('jira')
    expect(normalizeApmId('jira')).toBe('jira')
    expect(normalizeApmId('git_agent')).toBe(normalizeApmId('git-agent'))
    expect(normalizeApmId(' My Skill ')).toBe('myskill')
  })
})

describe('readApmResolutionMap', () => {
  it('merges project resolutions over global ones', () => {
    setApmResolution('global', 'agent', 'Auditor', 'apm')
    setApmResolution('project', 'agent', 'auditor', 'existing', '/repo')
    expect(readApmResolutionMap()).toEqual({ 'agent.auditor': 'apm' })
    expect(readApmResolutionMap('/repo')).toEqual({ 'agent.auditor': 'existing' })
    expect(resolutionKey('agent', 'Auditor')).toBe('agent.auditor')
  })
})

describe('resolveApmItems', () => {
  const deployed = (paths: string[], skills: string[] = []) => ({
    ids: {
      skills: new Set(skills),
      agents: new Set<string>(),
      workflows: new Set<string>(),
      commands: new Set<string>(),
      scripts: new Set<string>(),
    },
    paths: new Set(paths),
  })

  const describe = (item: { id: string; path?: string }) => ({ id: item.id, path: item.path })
  const withApm = (item: { id: string; path?: string; apm?: boolean }, apm: boolean) => ({ ...item, apm })

  it('keeps the existing item by default when an APM file collides with a user file', () => {
    const items = [
      { id: 'jira', path: '/repo/.agents/skills/jira/SKILL.md' },
      { id: 'Jira', path: '/repo/.openfox/skills/Jira/SKILL.md' },
    ]
    const result = resolveApmItems(
      items,
      'skill',
      deployed(['/repo/.agents/skills/jira/SKILL.md']),
      {},
      describe,
      withApm,
    )
    expect(result).toEqual([{ id: 'Jira', path: '/repo/.openfox/skills/Jira/SKILL.md', apm: false }])
  })

  it('keeps the APM item when the resolution says so', () => {
    const items = [
      { id: 'jira', path: '/repo/.agents/skills/jira/SKILL.md' },
      { id: 'Jira', path: '/repo/.openfox/skills/Jira/SKILL.md' },
    ]
    const resolutions = { [resolutionKey('skill', 'jira')]: 'apm' as const }
    const result = resolveApmItems(
      items,
      'skill',
      deployed(['/repo/.agents/skills/jira/SKILL.md']),
      resolutions,
      describe,
      withApm,
    )
    expect(result).toEqual([{ id: 'jira', path: '/repo/.agents/skills/jira/SKILL.md', apm: true }])
  })

  it('tags an APM-deployed file and leaves user files alone', () => {
    const items = [
      { id: 'from-apm', path: '/repo/.agents/skills/from-apm/SKILL.md' },
      { id: 'hand-written', path: '/repo/.openfox/skills/hand-written/SKILL.md' },
    ]
    const result = resolveApmItems(
      items,
      'skill',
      deployed(['/repo/.agents/skills/from-apm/SKILL.md']),
      {},
      describe,
      withApm,
    )
    expect(result).toEqual([
      { id: 'from-apm', path: '/repo/.agents/skills/from-apm/SKILL.md', apm: true },
      { id: 'hand-written', path: '/repo/.openfox/skills/hand-written/SKILL.md', apm: false },
    ])
  })

  it('tags a copy served from .openfox when the ID was deployed by APM', () => {
    const items = [{ id: 'from-apm', path: '/repo/.openfox/skills/from-apm/SKILL.md' }]
    const result = resolveApmItems(items, 'skill', deployed([], ['from-apm']), {}, describe, withApm)
    expect(result[0]?.apm).toBe(true)
  })

  it('hides an APM item the user disabled, keeping the user file on a conflict', () => {
    const items = [
      { id: 'review', path: '/repo/.agents/skills/review/SKILL.md' },
      { id: 'keep', path: '/repo/.agents/skills/keep/SKILL.md' },
      { id: 'mine', path: '/repo/.openfox/skills/mine/SKILL.md' },
    ]
    const result = resolveApmItems(
      items,
      'skill',
      deployed(['/repo/.agents/skills/review/SKILL.md', '/repo/.agents/skills/keep/SKILL.md']),
      {},
      describe,
      withApm,
      new Set(['skill.review', 'skill.mine']),
    )
    expect(result.map((item) => item.id)).toEqual(['keep', 'mine'])
  })

  it('deduplicates identical IDs from the same side, keeping the last', () => {
    const items = [
      { id: 'dup', path: '/a/x.md', apm: false },
      { id: 'dup', path: '/b/x.md', apm: false },
    ]
    const result = resolveApmItems(items, 'skill', deployed([]), {}, describe, withApm)
    expect(result).toEqual([{ id: 'dup', path: '/b/x.md', apm: false }])
  })
})

describe('detectApmConflicts', () => {
  it('reports the conflicts of one package, defaulting to keep existing', async () => {
    const { mkdir, mkdtemp, rm, writeFile } = await import('node:fs/promises')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const dir = await mkdtemp(join(tmpdir(), 'apm-conflicts-test-'))
    try {
      await mkdir(join(dir, '.openfox', 'skills', 'GTEC_Testing'), { recursive: true })
      await writeFile(
        join(dir, '.openfox', 'skills', 'GTEC_Testing', 'SKILL.md'),
        '---\nname: GTEC_Testing\ndescription: d\n---\n\nPrompt.\n',
      )
      await mkdir(join(dir, '.openfox', 'workflows'), { recursive: true })
      await writeFile(
        join(dir, '.openfox', 'workflows', 'us-to-mr.workflow.json'),
        JSON.stringify({ metadata: { id: 'us-to-mr', name: 'US to MR', description: '', version: '1' }, steps: [] }),
      )
      await mkdir(join(dir, '.openfox', 'commands'), { recursive: true })
      await writeFile(
        join(dir, '.openfox', 'commands', 'git-status-all.command.md'),
        '---\nid: git-status-all\nname: Git Status All\n---\n\nRun git status.\n',
      )
      await mkdir(join(dir, '.openfox', 'scripts'), { recursive: true })
      await writeFile(
        join(dir, '.openfox', 'scripts', 'jira-setup.script.md'),
        '---\nid: jira-setup\nname: Jira setup\n---\necho jira\n',
      )

      const { detectApmConflicts, setApmMcpServersProvider } = await import('./conflicts.js')
      setApmMcpServersProvider(() => [
        { name: 'jira', source: 'apm' },
        { name: 'Jira', source: 'config' },
      ])
      const conflicts = await detectApmConflicts({
        skills: ['gtec-testing'],
        agents: [],
        workflows: ['US-to-MR'],
        commands: ['Git-Status-All'],
        scripts: ['jira-setup'],
        mcpServers: ['jira'],
        workdir: dir,
      })

      expect(conflicts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: 'skill',
            apmId: 'gtec-testing',
            existingId: 'GTEC_Testing',
            resolution: 'existing',
          }),
          expect.objectContaining({ kind: 'workflow', normalizedId: 'ustomr', resolution: 'existing' }),
          expect.objectContaining({
            kind: 'command',
            normalizedId: 'gitstatusall',
            existingId: 'git-status-all',
            resolution: 'existing',
          }),
          expect.objectContaining({ kind: 'script', normalizedId: 'jirasetup', resolution: 'existing' }),
          expect.objectContaining({ kind: 'mcp', normalizedId: 'jira', existingId: 'Jira', resolution: 'existing' }),
        ]),
      )
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('ignores items owned by other APM packages', async () => {
    const { setApmMcpServersProvider, detectApmConflicts: detect } = await import('./conflicts.js')
    setApmMcpServersProvider(() => [{ name: 'jira', source: 'apm' }])
    expect(await detect({ skills: [], agents: [], workflows: [], mcpServers: ['jira'] })).toEqual([])
  })

  it('does not report a relocated APM copy as an existing project item', async () => {
    const { mkdir, mkdtemp, rm, writeFile } = await import('node:fs/promises')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const { createHash } = await import('node:crypto')
    const dir = await mkdtemp(join(tmpdir(), 'apm-conflicts-relocated-test-'))
    const sha = (body: string): string => `sha256:${createHash('sha256').update(body).digest('hex')}`
    const write = async (rel: string, body: string): Promise<void> => {
      const file = join(dir, rel)
      await mkdir(join(file, '..'), { recursive: true })
      await writeFile(file, body)
    }
    try {
      const skillBody = '---\nname: gtec-testing\ndescription: d\n---\n\nPrompt.\n'
      // What relocation leaves on disk: the APM copies, moved under .openfox/.
      await write('.openfox/skills/gtec-testing/SKILL.md', skillBody)
      await writeFile(
        join(dir, 'apm.lock.yaml'),
        [
          'lockfile_version: "1"',
          'dependencies:',
          '  - repo_url: acme/common',
          '    name: common',
          '    deployed_files:',
          '      - .agents/skills/gtec-testing/SKILL.md',
          '    deployed_file_hashes:',
          `      .agents/skills/gtec-testing/SKILL.md: ${sha(skillBody)}`,
        ].join('\n'),
      )

      const { setApmMcpServersProvider, detectApmConflicts: detect } = await import('./conflicts.js')
      setApmMcpServersProvider(() => [])
      expect(
        await detect({ skills: ['gtec-testing'], agents: [], workflows: [], mcpServers: [], workdir: dir }),
      ).toEqual([])

      // A user file with that ID (different bytes) is a real conflict.
      await write('.openfox/skills/gtec-testing/SKILL.md', `${skillBody}Mine.\n`)
      const conflicts = await detect({
        skills: ['gtec-testing'],
        agents: [],
        workflows: [],
        mcpServers: [],
        workdir: dir,
      })
      expect(conflicts).toEqual([
        expect.objectContaining({ kind: 'skill', apmId: 'gtec-testing', existingSource: 'project-openfox' }),
      ])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
