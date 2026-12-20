import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { ApmUpdateChecker } from './update-checker.js'
import { setApmRunnerForTests } from './cli.js'
import { setApmAutoUpdate } from './state.js'
import { closeDatabase, initDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'apm-update-checker-test-'))
  closeDatabase()
  const config = loadConfig()
  config.database.path = ':memory:'
  initDatabase(config)
})

afterEach(async () => {
  setApmRunnerForTests(null)
  await rm(tempDir, { recursive: true, force: true })
})

describe('ApmUpdateChecker', () => {
  it('checks project lockfile hourly interval and emits notification when outdated without auto-update', async () => {
    await writeFile(join(tempDir, 'apm.lock.yaml'), 'lockfile_version: "1"\ndependencies: []\n')
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args) => {
        if (args[0] === 'outdated') {
          return {
            stdout: JSON.stringify({
              ok: true,
              data: { packages: [{ lock_key: 'acme/skills', status: 'outdated', latest: 'v2.0.0' }] },
            }),
            stderr: '',
            exitCode: 0,
          }
        }
        return { stdout: '', stderr: 'unexpected', exitCode: 1 }
      },
    })

    const emit = vi.fn()
    const statusChanged = vi.fn(async () => {})
    setApmAutoUpdate('project', false, tempDir)

    const checker = new ApmUpdateChecker({
      notifications: { emit } as never,
      intervalMs: 3_600_000,
      onStatusChanged: statusChanged,
    })

    await checker.checkScope('project', tempDir, 'Demo')
    expect(emit).toHaveBeenCalledTimes(1)
    expect(emit.mock.calls[0]![0]).toBe('openfox')
    expect(emit.mock.calls[0]![1].title.en).toContain('APM updates available')
    expect(statusChanged).toHaveBeenCalledWith('project', tempDir)
  })

  it('auto-updates when enabled for the scope', async () => {
    await writeFile(join(tempDir, 'apm.yml'), 'name: demo\nversion: 1.0.0\ntargets: [claude]\n')
    await writeFile(join(tempDir, 'apm.lock.yaml'), 'lockfile_version: "1"\ndependencies: []\n')
    setApmAutoUpdate('project', true, tempDir)
    const commands: string[][] = []
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args) => {
        commands.push(args)
        if (args[0] === 'outdated') {
          return {
            stdout: JSON.stringify({
              ok: true,
              data: { packages: [{ lock_key: 'acme/skills', status: 'outdated', latest: 'v2.0.0' }] },
            }),
            stderr: '',
            exitCode: 0,
          }
        }
        return { stdout: 'updated', stderr: '', exitCode: 0 }
      },
    })

    const emit = vi.fn()
    const scopeUpdated = vi.fn(async () => {})
    const checker = new ApmUpdateChecker({
      notifications: { emit } as never,
      intervalMs: 3_600_000,
      onScopeUpdated: scopeUpdated,
    })

    await checker.checkScope('project', tempDir, 'Demo')
    expect(commands.some((args) => args.includes('update') && args.includes('--yes'))).toBe(true)
    expect(scopeUpdated).toHaveBeenCalledWith('project', tempDir)
    expect(emit).toHaveBeenCalledTimes(1)
    expect(emit.mock.calls[0]![1].title.en).toContain('APM packages updated')
  })

  it('skips scopes without a lockfile', async () => {
    const commands: string[][] = []
    setApmRunnerForTests({
      binary: { available: true, path: 'apm', version: '0.34.0' },
      exec: async (_bin, args) => {
        commands.push(args)
        return { stdout: '', stderr: '', exitCode: 0 }
      },
    })
    const checker = new ApmUpdateChecker({ intervalMs: 3_600_000 })
    await checker.checkScope('project', tempDir, 'Demo')
    expect(commands).toEqual([])
  })
})
