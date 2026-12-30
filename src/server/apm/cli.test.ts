import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  addDependencyToManifest,
  checkApmOutdated,
  classifyDeployedFiles,
  getApmScopePaths,
  getApmStatus,
  installApmPackage,
  normalizeApmRepoKey,
  parseApmLockfile,
  parseApmManifest,
  parseOutdatedOutput,
  setApmRunnerForTests,
  uninstallApmPackage,
  updateApmPackages,
  validateApmPackageRef,
} from './cli.js'
import { clearCachedOutdated, getApmAutoUpdate, setApmAutoUpdate } from './state.js'
import { closeDatabase, initDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'apm-cli-test-'))
  clearCachedOutdated('project', tempDir)
  closeDatabase()
  const config = loadConfig()
  config.database.path = ':memory:'
  initDatabase(config)
})

afterEach(async () => {
  setApmRunnerForTests(null)
  clearCachedOutdated('project', tempDir)
  await rm(tempDir, { recursive: true, force: true })
})

describe('validateApmPackageRef', () => {
  it('accepts git URLs, shorthands and refs', () => {
    expect(validateApmPackageRef('owner/repo')).toBe('owner/repo')
    expect(validateApmPackageRef('  owner/repo#v1.0.0 ')).toBe('owner/repo#v1.0.0')
    expect(validateApmPackageRef('https://github.com/owner/repo.git')).toBe('https://github.com/owner/repo.git')
  })

  it('rejects empty, whitespace and option-looking refs', () => {
    expect(() => validateApmPackageRef('   ')).toThrow(/empty/)
    expect(() => validateApmPackageRef('owner/repo extra')).toThrow(/whitespace/)
    expect(() => validateApmPackageRef('--target')).toThrow(/Invalid/)
  })
})

describe('normalizeApmRepoKey', () => {
  it('normalizes GitHub URLs and shorthands identically', () => {
    expect(normalizeApmRepoKey('https://github.com/Org/Repo.git#v1')).toBe('Org/Repo')
    expect(normalizeApmRepoKey('git@github.com:Org/Repo.git')).toBe('Org/Repo')
    expect(normalizeApmRepoKey('Org/Repo#v1.2.0')).toBe('Org/Repo')
    expect(normalizeApmRepoKey('https://gitlab.com/team/lib.git')).toBe('gitlab.com/team/lib')
  })
})

describe('parseApmManifest', () => {
  it('parses string and object apm dependencies with refs', async () => {
    const manifestPath = join(tempDir, 'apm.yml')
    await writeFile(
      manifestPath,
      [
        'name: proj',
        'version: 1.0.0',
        'targets: [claude, copilot]',
        'dependencies:',
        '  apm:',
        '    - owner/alpha#v1.2.0',
        '    - git: https://github.com/acme/beta.git',
        '      path: packages/tool',
        '      ref: main',
      ].join('\n'),
    )
    const manifest = await parseApmManifest(manifestPath)
    expect(manifest).not.toBeNull()
    expect(manifest!.targets).toEqual(['claude', 'copilot'])
    expect(manifest!.dependencies[0]).toMatchObject({
      raw: 'owner/alpha#v1.2.0',
      repoKey: 'owner/alpha',
      ref: 'v1.2.0',
    })
    expect(manifest!.dependencies[1]).toMatchObject({
      repoKey: 'acme/beta/packages/tool',
      ref: 'main',
    })
  })

  it('returns null when the manifest is missing', async () => {
    expect(await parseApmManifest(join(tempDir, 'nope.yml'))).toBeNull()
  })
})

describe('parseApmLockfile', () => {
  it('extracts deployed dependencies, mcp servers and provenance', async () => {
    const lockPath = join(tempDir, 'apm.lock.yaml')
    await writeFile(
      lockPath,
      [
        'lockfile_version: "1"',
        'dependencies:',
        '  - repo_url: acme/skills',
        '    name: skills',
        '    version: 1.0.0',
        '    resolved_ref: v1.0.0',
        '    resolved_commit: abc123',
        '    package_type: apm_package',
        '    deployed_files:',
        '      - .agents/skills/review/SKILL.md',
        '      - .opencode/agents/tester.md',
        'mcp_servers:',
        '  - docs',
        'mcp_configs:',
        '  docs:',
        '    type: http',
        '    url: https://mcp.example.com/mcp',
        'mcp_config_provenance:',
        '  docs: skills',
      ].join('\n'),
    )
    const lock = await parseApmLockfile(lockPath)
    expect(lock).not.toBeNull()
    expect(lock!.dependencies[0]).toMatchObject({
      repoUrl: 'acme/skills',
      name: 'skills',
      resolvedRef: 'v1.0.0',
      deployedFiles: ['.agents/skills/review/SKILL.md', '.opencode/agents/tester.md'],
    })
    expect(lock!.mcpServers).toEqual(['docs'])
    expect(lock!.mcpConfigs['docs']).toMatchObject({ type: 'http', url: 'https://mcp.example.com/mcp' })
    expect(lock!.mcpConfigProvenance).toEqual({ docs: 'skills' })
  })
})

describe('classifyDeployedFiles', () => {
  it('classifies skills, agents, workflows, commands and scripts regardless of target folder', () => {
    expect(
      classifyDeployedFiles([
        '.agents/skills/hello/SKILL.md',
        '.claude/skills/review/SKILL.md',
        '.opencode/agents/tester.md',
        '.github/agents/reviewer.agent.md',
        '.claude/agents/debugger.md',
        '.claude/workflows/deploy.workflow.json',
        '.github/prompts/release-notes.prompt.md',
        '.claude/commands/git-status-all.md',
        '.openfox/scripts/jira-setup.script.md',
        'README.md',
      ]),
    ).toEqual({
      skills: ['hello', 'review'],
      agents: ['debugger', 'reviewer', 'tester'],
      workflows: ['deploy'],
      commands: ['git-status-all', 'release-notes'],
      scripts: ['jira-setup'],
    })
  })
})

describe('parseOutdatedOutput', () => {
  it('parses JSON envelope output', () => {
    const entries = parseOutdatedOutput(
      JSON.stringify({
        ok: true,
        data: {
          packages: [
            {
              package: 'acme/skills',
              lock_key: 'acme/skills',
              status: 'outdated',
              current: 'v1.0.0',
              latest: 'v1.1.0',
            },
            { package: 'acme/other', lock_key: 'acme/other', status: 'up-to-date' },
          ],
        },
      }),
    )
    expect(entries).toEqual([
      { packageKey: 'acme/skills', status: 'outdated', current: 'v1.0.0', latest: 'v1.1.0' },
      { packageKey: 'acme/other', status: 'up-to-date' },
    ])
  })

  it('parses text rows', () => {
    const entries = parseOutdatedOutput(
      ['Package          Current  Latest   Status', 'acme/skills      v1.0.0   v1.4.1   outdated'].join('\n'),
    )
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ packageKey: 'acme/skills', status: 'outdated', latest: 'v1.4.1' })
  })

  it('parses Rich table rows and ignores log/summary lines', () => {
    const entries = parseOutdatedOutput(
      [
        '',
        '                                   Dependency Status                            ',
        '┏━━━━━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━━┳━━━━━━━━━━━━┳━━━━━━━━━━━━━━┳━━━━━━━━━━━━━━━',
        '┃ Package              ┃ Current    ┃ Latest     ┃ Status       ┃ Source        ',
        '┡━━━━━━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━━╇━━━━━━━━━━━━╇━━━━━━━━━━━━━━╇━━━━━━━━━━━━━━━',
        '│ anthropics/claude-code │ v2.1.95    │ v2.1.358   │ outdated     │ git tags      ',
        '└──────────────────────┴────────────┴────────────┴──────────────┴───────────────',
        '[!] 1 outdated dependency found',
      ].join('\n'),
    )
    expect(entries).toEqual([
      { packageKey: 'anthropics/claude-code', status: 'outdated', current: 'v2.1.95', latest: 'v2.1.358' },
    ])
  })
})

describe('CLI invocation', () => {
  it('runs apm install with -g for global and in workdir for project', async () => {
    await mkdir(join(tempDir, '.claude'), { recursive: true })
    const calls: Array<{ args: string[]; cwd: string }> = []
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args, opts) => {
        calls.push({ args, cwd: opts.cwd })
        return { stdout: 'ok', stderr: '', exitCode: 0 }
      },
    })

    const project = await installApmPackage('project', 'owner/repo#v1.0.0', tempDir)
    expect(project.ok).toBe(true)
    expect(calls[0]!.args).toEqual(['install', 'owner/repo#v1.0.0'])
    expect(calls[0]!.cwd).toBe(tempDir)

    const global = await installApmPackage('global', 'owner/repo')
    expect(global.ok).toBe(true)
    expect(calls[1]!.args).toContain('-g')

    const removed = await uninstallApmPackage('project', 'owner/repo#v1.0.0', tempDir)
    expect(removed.ok).toBe(true)
    expect(calls[2]!.args).toEqual(['uninstall', 'owner/repo#v1.0.0'])
  })

  it('reinstalls and retries uninstall once when APM refuses on stale target files', async () => {
    await writeFile(
      join(tempDir, 'apm.yml'),
      'name: proj\nversion: 1.0.0\ntargets: [claude]\ndependencies:\n  apm:\n    - owner/repo\n',
    )
    const calls: string[][] = []
    let uninstallAttempts = 0
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args) => {
        calls.push(args)
        if (args[0] === 'uninstall') {
          uninstallAttempts += 1
          return uninstallAttempts === 1
            ? {
                stdout: '',
                stderr: [
                  '[x] Package owner/repo not found in apm_modules/',
                  '[!] Retained user-edited file .agents/skills/hello/SKILL.md from owner/repo; resolve it and retry.',
                  '[x] Uninstall could not remove tracked target files.',
                ].join('\n'),
                exitCode: 1,
              }
            : { stdout: 'Uninstalled', stderr: '', exitCode: 0 }
        }
        return { stdout: 'installed', stderr: '', exitCode: 0 }
      },
    })

    const removed = await uninstallApmPackage('project', 'owner/repo', tempDir)

    expect(removed.ok).toBe(true)
    expect(calls.map((c) => c[0])).toEqual(['uninstall', 'install', 'uninstall'])
    expect(uninstallAttempts).toBe(2)
  })

  it('collapses duplicate declarations of the same package before uninstalling', async () => {
    await writeFile(
      join(tempDir, 'apm.yml'),
      [
        'name: proj',
        'version: 1.0.0',
        'dependencies:',
        '  apm:',
        '    - git: ssh://git@git.example.com/group/repo.git',
        '      path: common',
        '      ref: common-v1.0.0',
        '    - git: ssh://git@git.example.com/group/repo.git',
        '      path: common',
      ].join('\n'),
    )
    const calls: string[][] = []
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args) => {
        calls.push(args)
        return { stdout: 'ok', stderr: '', exitCode: 0 }
      },
    })

    const removed = await uninstallApmPackage('project', 'git.example.com/group/repo/common', tempDir)

    expect(removed.ok).toBe(true)
    const manifest = await parseApmManifest(join(tempDir, 'apm.yml'))
    expect(manifest?.dependencies).toHaveLength(1)
    expect(manifest?.dependencies[0]).toMatchObject({ ref: 'common-v1.0.0' })
  })

  it('replaces the declaration instead of duplicating when reinstalling with another ref', async () => {
    const manifestPath = join(tempDir, 'apm.yml')
    const dep = { git: 'ssh://git@git.example.com/group/repo.git', path: 'common' }
    expect(await addDependencyToManifest(manifestPath, dep)).toBe(true)
    expect(await addDependencyToManifest(manifestPath, dep)).toBe(false)
    expect(await addDependencyToManifest(manifestPath, { ...dep, ref: 'common-v1.0.0' })).toBe(true)

    const manifest = await parseApmManifest(manifestPath)
    expect(manifest?.dependencies).toHaveLength(1)
    expect(manifest?.dependencies[0]).toMatchObject({ ref: 'common-v1.0.0' })
  })

  it('does not retry uninstall for an unrelated failure', async () => {
    await writeFile(
      join(tempDir, 'apm.yml'),
      'name: proj\nversion: 1.0.0\ntargets: [claude]\ndependencies:\n  apm:\n    - owner/repo\n',
    )
    const calls: string[][] = []
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args) => {
        calls.push(args)
        return { stdout: '', stderr: 'network error', exitCode: 1 }
      },
    })

    const removed = await uninstallApmPackage('project', 'owner/repo', tempDir)

    expect(removed.ok).toBe(false)
    expect(calls.map((c) => c[0])).toEqual(['uninstall'])
  })

  it('runs apm update --yes and records timestamps', async () => {
    await mkdir(join(tempDir, '.claude'), { recursive: true })
    await writeFile(join(tempDir, 'apm.yml'), 'name: proj\nversion: 1.0.0\ntargets: [claude]\n')
    const calls: string[][] = []
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args, opts) => {
        void opts
        calls.push(args)
        return { stdout: 'updated', stderr: '', exitCode: 0 }
      },
    })
    const res = await updateApmPackages('project', undefined, tempDir)
    expect(res.ok).toBe(true)
    expect(calls[0]).toEqual(['update', '--yes'])
  })

  it('reports apm outdated results and caches them', async () => {
    await writeFile(join(tempDir, 'apm.lock.yaml'), 'lockfile_version: "1"\ndependencies: []\n')
    let invocations = 0
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args) => {
        invocations++
        expect(args).toEqual(['outdated'])
        return {
          stdout: JSON.stringify({
            ok: true,
            data: { packages: [{ lock_key: 'acme/skills', status: 'outdated', latest: 'v2.0.0' }] },
          }),
          stderr: '',
          exitCode: 0,
        }
      },
    })
    const cache = await checkApmOutdated('project', tempDir)
    expect(cache.outdatedCount).toBe(1)
    expect(invocations).toBe(1)
  })

  it('retries apm outdated over ssh when an ssh:// dep resolves as unknown', async () => {
    await writeFile(
      join(tempDir, 'apm.yml'),
      [
        'name: proj',
        'version: 1.0.0',
        'targets: [claude]',
        'dependencies:',
        '  apm:',
        '    - git: ssh://git@git.example.com/group/repo.git',
        '      path: common',
      ].join('\n'),
    )
    await writeFile(join(tempDir, 'apm.lock.yaml'), 'lockfile_version: "1"\ndependencies: []\n')
    const seenEnvs: Array<Record<string, string>> = []
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, _args, opts) => {
        seenEnvs.push(opts.env)
        const sshForced = opts.env['APM_GIT_PROTOCOL'] === 'ssh'
        return {
          stdout: sshForced
            ? [
                '┃ Package                                            ┃ Current  ┃ Latest   ┃ Status       ┃ Source       ┃',
                '│ git.example.com/group/repo/common │ (default) │ c0f901d0 │ outdated │ git branch │',
              ].join('\n')
            : [
                '┃ Package                                            ┃ Current  ┃ Latest   ┃ Status       ┃ Source       ┃',
                '│ git.example.com/group/repo/common │ (none) │ - │ unknown │ │',
              ].join('\n'),
          stderr: '',
          exitCode: 0,
        }
      },
    })
    const cache = await checkApmOutdated('project', tempDir)
    expect(seenEnvs).toHaveLength(2)
    expect(seenEnvs[1]!['APM_GIT_PROTOCOL']).toBe('ssh')
    expect(cache.outdatedCount).toBe(1)
    expect(cache.packages[0]).toMatchObject({ status: 'outdated', latest: 'c0f901d0' })
  })

  it('installs with default target when the project has no harness signal', async () => {
    const calls: string[][] = []
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args, opts) => {
        void opts
        calls.push(args)
        return { stdout: 'ok', stderr: '', exitCode: 0 }
      },
    })
    await installApmPackage('project', 'owner/repo', tempDir)
    expect(calls[0]).toEqual(['install', 'owner/repo', '--target', 'copilot'])
  })

  it('returns a clear error when apm CLI is unavailable', async () => {
    setApmRunnerForTests({ binary: { available: false }, exec: vi.fn() })
    const res = await installApmPackage('project', 'owner/repo', tempDir)
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/APM CLI/)
  })
})

describe('getApmScopePaths', () => {
  it('uses APM home for global scope and workdir for project scope', () => {
    const globalPaths = getApmScopePaths('global')
    expect(globalPaths.manifestPath.endsWith('apm.yml')).toBe(true)
    const projectPaths = getApmScopePaths('project', tempDir)
    expect(projectPaths.lockfilePath).toBe(join(tempDir, 'apm.lock.yaml'))
    expect(() => getApmScopePaths('project')).toThrow(/workdir is required/)
  })
})

describe('getApmStatus + auto-update setting', () => {
  it('enumerates installed deps, skills, agents and MCP servers', async () => {
    await mkdir(join(tempDir, '.claude'), { recursive: true })
    await writeFile(
      join(tempDir, 'apm.yml'),
      ['name: proj', 'version: 1.0.0', 'targets: [claude]', 'dependencies:', '  apm:', '    - acme/skills#v1.0.0'].join(
        '\n',
      ),
    )
    await writeFile(
      join(tempDir, 'apm.lock.yaml'),
      [
        'lockfile_version: "1"',
        'dependencies:',
        '  - repo_url: acme/skills',
        '    name: skills',
        '    version: 1.0.0',
        '    resolved_ref: v1.0.0',
        '    package_type: apm_package',
        '    deployed_files:',
        '      - .agents/skills/review/SKILL.md',
        '      - .claude/agents/auditor.md',
        'mcp_servers:',
        '  - docs',
        'mcp_configs:',
        '  docs:',
        '    type: stdio',
        '    command: npx',
        'mcp_config_provenance:',
        '  docs: skills',
      ].join('\n'),
    )
    setApmRunnerForTests({ binary: { available: true, path: '/opt/apm', version: '0.34.0' } })

    const status = await getApmStatus('project', tempDir)
    expect(status.available).toBe(true)
    expect(status.skills).toEqual(['review'])
    expect(status.agents).toEqual(['auditor'])
    expect(status.mcpServers).toEqual([{ name: 'docs', transport: 'stdio', command: 'npx', provenance: 'skills' }])
    expect(status.dependencies).toHaveLength(1)
    expect(status.dependencies[0]).toMatchObject({
      ref: 'acme/skills#v1.0.0',
      name: 'skills',
      skills: ['review'],
      agents: ['auditor'],
      mcpServers: ['docs'],
    })
    expect(status.checkIntervalMs).toBe(3_600_000)

    setApmAutoUpdate('project', true, tempDir)
    expect(getApmAutoUpdate('project', tempDir)).toBe(true)
    setApmAutoUpdate('project', false, tempDir)
    expect(getApmAutoUpdate('project', tempDir)).toBe(false)
  })
})
