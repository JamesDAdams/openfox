// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'
import type { AddressInfo } from 'node:net'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createApmRoutes } from './apm.js'
import { closeDatabase, initDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'
import { setApmRunnerForTests } from '../apm/cli.js'

async function request(
  server: ReturnType<express.Express['listen']>,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const { port } = server.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

describe('APM routes', () => {
  let server: ReturnType<express.Express['listen']>
  let tempDir: string
  const onScopeMutated = vi.fn(async () => {})
  const onStatusChanged = vi.fn(async () => {})

  beforeEach(async () => {
    vi.clearAllMocks()
    tempDir = await mkdtemp(join(tmpdir(), 'apm-routes-test-'))
    closeDatabase()
    const config = loadConfig()
    config.database.path = ':memory:'
    initDatabase(config)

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
        return { stdout: 'done', stderr: '', exitCode: 0 }
      },
    })

    const app = express()
    app.use(express.json())
    app.use(
      '/api/apm',
      createApmRoutes({
        onScopeMutated,
        onStatusChanged,
      }),
    )
    server = app.listen(0)
  })

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    setApmRunnerForTests(null)
    closeDatabase()
    await rm(tempDir, { recursive: true, force: true })
  })

  it('validates scope params', async () => {
    const badScope = await request(server, 'GET', '/api/apm/status?scope=wat')
    expect(badScope.status).toBe(400)
    const missingWorkdir = await request(server, 'GET', '/api/apm/status?scope=project')
    expect(missingWorkdir.status).toBe(400)
  })

  it('installs, checks updates, updates, toggles auto-update and uninstalls', async () => {
    await writeFile(join(tempDir, 'apm.yml'), 'name: demo\nversion: 1.0.0\ntargets: [claude]\n')
    await writeFile(join(tempDir, 'apm.lock.yaml'), 'lockfile_version: "1"\ndependencies: []\n')

    const install = await request(server, 'POST', '/api/apm/install', {
      scope: 'project',
      workdir: tempDir,
      repoRef: 'acme/skills#v1.0.0',
    })
    expect(install.status).toBe(200)
    expect(install.json['ok']).toBe(true)
    expect(onScopeMutated).toHaveBeenCalledWith('project', tempDir)

    const check = await request(server, 'POST', '/api/apm/check-updates', {
      scope: 'project',
      workdir: tempDir,
    })
    expect(check.status).toBe(200)
    expect((check.json['outdated'] as { outdatedCount: number }).outdatedCount).toBe(1)
    expect(onStatusChanged).toHaveBeenCalledWith('project', tempDir)

    const update = await request(server, 'POST', '/api/apm/update', {
      scope: 'project',
      workdir: tempDir,
    })
    expect(update.status).toBe(200)
    expect(update.json['ok']).toBe(true)

    const toggle = await request(server, 'PUT', '/api/apm/auto-update', {
      scope: 'project',
      workdir: tempDir,
      enabled: true,
    })
    expect(toggle.status).toBe(200)
    expect((toggle.json['status'] as { autoUpdate: boolean }).autoUpdate).toBe(true)

    const uninstall = await request(server, 'POST', '/api/apm/uninstall', {
      scope: 'project',
      workdir: tempDir,
      pkgRef: 'acme/skills#v1.0.0',
    })
    expect(uninstall.status).toBe(200)
    expect(uninstall.json['ok']).toBe(true)
  })

  it('requires valid mutation payloads', async () => {
    const noRepo = await request(server, 'POST', '/api/apm/install', { scope: 'project', workdir: tempDir })
    expect(noRepo.status).toBe(400)
    const badToggle = await request(server, 'PUT', '/api/apm/auto-update', {
      scope: 'project',
      workdir: tempDir,
      enabled: 'yes',
    })
    expect(badToggle.status).toBe(400)
    const badKind = await request(server, 'PUT', '/api/apm/resolution', {
      scope: 'project',
      workdir: tempDir,
      kind: 'nope',
      id: 'jira',
      resolution: 'apm',
    })
    expect(badKind.status).toBe(400)
    const badResolution = await request(server, 'PUT', '/api/apm/resolution', {
      scope: 'project',
      workdir: tempDir,
      kind: 'mcp',
      id: 'jira',
      resolution: 'both',
    })
    expect(badResolution.status).toBe(400)
  })

  it('stores a conflict resolution and reports it back in the status', async () => {
    await writeFile(
      join(tempDir, 'apm.lock.yaml'),
      [
        'lockfile_version: "1"',
        'dependencies:',
        '  - repo_url: acme/skills',
        '    name: skills',
        '    deployed_files:',
        '      - .agents/skills/review/SKILL.md',
      ].join('\n'),
    )

    const saved = await request(server, 'PUT', '/api/apm/resolution', {
      scope: 'project',
      workdir: tempDir,
      kind: 'skill',
      id: 'review',
      resolution: 'apm',
    })
    expect(saved.status).toBe(200)
    expect(saved.json['ok']).toBe(true)

    const { readApmResolutionMap } = await import('../apm/resolve.js')
    expect(readApmResolutionMap(tempDir)).toEqual({ 'skill.review': 'apm' })
  })

  it('stores an item disable toggle and reports it in the package status', async () => {
    await writeFile(join(tempDir, 'apm.yml'), ['dependencies:', '  apm:', '    - acme/skills#v1.0.0'].join('\n'))
    await writeFile(
      join(tempDir, 'apm.lock.yaml'),
      [
        'lockfile_version: "1"',
        'dependencies:',
        '  - repo_url: acme/skills',
        '    name: skills',
        '    deployed_files:',
        '      - .agents/skills/review/SKILL.md',
        'mcp_servers:',
        '  - docs',
      ].join('\n'),
    )

    const saved = await request(server, 'PUT', '/api/apm/item-disabled', {
      scope: 'project',
      workdir: tempDir,
      kind: 'skill',
      id: 'review',
      disabled: true,
    })
    expect(saved.status).toBe(200)
    expect(
      (saved.json['status'] as { dependencies: Array<{ disabled?: string[] }> }).dependencies[0]?.disabled,
    ).toEqual(['skill.review'])

    const bad = await request(server, 'PUT', '/api/apm/item-disabled', {
      scope: 'project',
      workdir: tempDir,
      kind: 'skill',
      id: 'review',
      disabled: 'yes',
    })
    expect(bad.status).toBe(400)
  })
})
