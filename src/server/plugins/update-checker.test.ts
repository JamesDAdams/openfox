import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PluginUpdateChecker } from './update-checker.js'
import { NotificationService } from './notifications.js'
import { setSetting } from '../db/settings.js'
import { closeDatabase, initDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'

const { execFileMock, execResponses } = vi.hoisted(() => {
  const execFileMock: any = vi.fn()
  const execResponses: Record<string, string> = {}
  execFileMock[Symbol.for('nodejs.util.promisify.custom')] = async (command: string, args: string[], opts: unknown) => {
    execFileMock(command, args, opts)
    const key = args.includes('rev-parse') ? 'rev-parse' : args.includes('ls-remote') ? 'ls-remote' : ''
    return { stdout: execResponses[key] ?? '', stderr: '' }
  }
  return { execFileMock, execResponses }
})
vi.mock('node:child_process', () => ({ execFile: execFileMock }))

describe('PluginUpdateChecker', () => {
  let configDirectory: string
  let notifications: NotificationService
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }

  beforeEach(async () => {
    closeDatabase()
    const config = loadConfig()
    config.database.path = ':memory:'
    initDatabase(config)
    configDirectory = await mkdtemp(join(tmpdir(), 'openfox-update-checker-'))
    await mkdir(join(configDirectory, 'plugins'), { recursive: true })
    notifications = new NotificationService()
  })

  afterEach(async () => {
    closeDatabase()
    await rm(configDirectory, { recursive: true, force: true })
  })

  it('maps intervals correctly', () => {
    const checker = new PluginUpdateChecker({ configDirectory, notifications, logger })
    expect(checker.getIntervalMs('1h')).toBe(3_600_000)
    expect(checker.getIntervalMs('6h')).toBe(21_600_000)
    expect(checker.getIntervalMs('24h')).toBe(86_400_000)
    expect(checker.getIntervalMs('startup')).toBeNull()
    expect(checker.getIntervalMs('unknown')).toBeNull()
  })

  it('reads settings from database', () => {
    const checker = new PluginUpdateChecker({ configDirectory, notifications, logger })
    setSetting(
      'notification_settings',
      JSON.stringify({ pluginUpdateNotificationEnabled: false, pluginUpdateCheckInterval: '24h' }),
    )
    const settings = checker.getSettings()
    expect(settings.pluginUpdateNotificationEnabled).toBe(false)
    expect(settings.pluginUpdateCheckInterval).toBe('24h')
  })

  it('checks npm plugin updates and emits notification when update is available', async () => {
    const pluginDir = join(configDirectory, 'plugins', 'test-plugin')
    await mkdir(pluginDir, { recursive: true })
    await writeFile(
      join(pluginDir, 'package.json'),
      JSON.stringify({
        name: 'test-plugin',
        version: '1.0.0',
        openfox: { apiVersion: 2, displayName: 'Test Plugin' },
      }),
    )

    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '1.2.0' }),
    })

    const emitSpy = vi.spyOn(notifications, 'emit')

    const checker = new PluginUpdateChecker({
      configDirectory,
      notifications,
      logger,
      fetcher: fetcher as unknown as typeof fetch,
    })

    const results = await checker.checkUpdates()
    expect(results).toHaveLength(1)
    expect(results[0]?.updateAvailable).toBe(true)
    expect(results[0]?.currentVersion).toBe('1.0.0')
    expect(results[0]?.latestVersion).toBe('1.2.0')
    expect(emitSpy).toHaveBeenCalledWith(
      'openfox',
      expect.objectContaining({
        title: { en: 'Update available: Test Plugin', fr: 'Mise à jour disponible : Test Plugin' },
      }),
    )

    // Verify subsequent check does not emit duplicate notification
    emitSpy.mockClear()
    await checker.checkUpdates()
    expect(emitSpy).not.toHaveBeenCalled()
  })

  it('discovers and checks scoped npm plugins in node_modules/@scope/pkg', async () => {
    const scopedDir = join(configDirectory, 'plugins', 'node_modules', '@openfox', 'scoped-plugin')
    await mkdir(scopedDir, { recursive: true })
    await writeFile(
      join(scopedDir, 'package.json'),
      JSON.stringify({
        name: '@openfox/scoped-plugin',
        version: '0.9.0',
        openfox: { apiVersion: 2, displayName: 'Scoped Plugin' },
      }),
    )

    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '1.0.0' }),
    })

    const emitSpy = vi.spyOn(notifications, 'emit')

    const checker = new PluginUpdateChecker({
      configDirectory,
      notifications,
      logger,
      fetcher: fetcher as unknown as typeof fetch,
    })

    const results = await checker.checkUpdates()
    expect(results).toHaveLength(1)
    expect(results[0]?.packageName).toBe('@openfox/scoped-plugin')
    expect(results[0]?.updateAvailable).toBe(true)
    expect(emitSpy).toHaveBeenCalledWith(
      'openfox',
      expect.objectContaining({
        title: { en: 'Update available: Scoped Plugin', fr: 'Mise à jour disponible : Scoped Plugin' },
      }),
    )
  })

  it('handles start and stop lifecycle gracefully', () => {
    setSetting(
      'notification_settings',
      JSON.stringify({ pluginUpdateNotificationEnabled: true, pluginUpdateCheckInterval: '6h' }),
    )
    const checker = new PluginUpdateChecker({ configDirectory, notifications, logger })
    checker.start()
    checker.stop()
  })

  it('passes the configured network proxy to git when probing a git-installed plugin', async () => {
    const pluginDir = join(configDirectory, 'plugins', 'git-plugin')
    await mkdir(join(pluginDir, '.git'), { recursive: true })
    await writeFile(
      join(pluginDir, 'package.json'),
      JSON.stringify({ name: 'git-plugin', version: '1.0.0', openfox: { apiVersion: 2, displayName: 'Git Plugin' } }),
    )
    setSetting('network.proxyUrl', 'http://localhost:9000')
    execResponses['rev-parse'] = 'a'.repeat(40) + '\n'
    execResponses['ls-remote'] = 'b'.repeat(40) + '\tHEAD\n'

    const checker = new PluginUpdateChecker({ configDirectory, notifications, logger })
    const results = await checker.checkUpdates()

    const lsRemoteCall = execFileMock.mock.calls.find((call: unknown[]) => (call[1] as string[]).includes('ls-remote'))
    expect(lsRemoteCall?.[2]).toMatchObject({
      env: expect.objectContaining({ HTTP_PROXY: 'http://localhost:9000', HTTPS_PROXY: 'http://localhost:9000' }),
    })
    expect(results.find((r) => r.packageName === 'git-plugin')?.updateAvailable).toBe(true)
  })

  describe('auto-update', () => {
    async function writeNpmPlugin(latestVersion = '1.2.0'): Promise<typeof fetch> {
      const pluginDir = join(configDirectory, 'plugins', 'auto-plugin')
      await mkdir(pluginDir, { recursive: true })
      await writeFile(
        join(pluginDir, 'package.json'),
        JSON.stringify({
          name: 'auto-plugin',
          version: '1.0.0',
          openfox: { apiVersion: 2, displayName: 'Auto Plugin' },
        }),
      )
      return vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ version: latestVersion }),
      }) as unknown as typeof fetch
    }

    it('reads pluginAutoUpdateEnabled from settings, defaulting to true', () => {
      const checker = new PluginUpdateChecker({ configDirectory, notifications, logger })
      expect(checker.getSettings().pluginAutoUpdateEnabled).toBe(true)

      setSetting('notification_settings', JSON.stringify({ pluginAutoUpdateEnabled: false }))
      expect(checker.getSettings().pluginAutoUpdateEnabled).toBe(false)

      setSetting('notification_settings', JSON.stringify({ pluginUpdateNotificationEnabled: false }))
      expect(checker.getSettings().pluginAutoUpdateEnabled).toBe(true)
    })

    it('does not reinstall when auto-update is disabled', async () => {
      setSetting('notification_settings', JSON.stringify({ pluginAutoUpdateEnabled: false }))
      const fetcher = await writeNpmPlugin()
      const autoUpdate = vi.fn().mockResolvedValue({ status: 'updated' })
      const checker = new PluginUpdateChecker({ configDirectory, notifications, logger, fetcher, autoUpdate })

      await checker.checkUpdates()

      expect(autoUpdate).not.toHaveBeenCalled()
    })

    it('does not reinstall on a manual (read-only) check', async () => {
      setSetting('notification_settings', JSON.stringify({ pluginAutoUpdateEnabled: true }))
      const fetcher = await writeNpmPlugin()
      const autoUpdate = vi.fn().mockResolvedValue({ status: 'updated' })
      const checker = new PluginUpdateChecker({ configDirectory, notifications, logger, fetcher, autoUpdate })

      const results = await checker.checkUpdates({ autoApply: false })

      expect(results).toHaveLength(1)
      expect(autoUpdate).not.toHaveBeenCalled()
    })

    it('skips a plugin the user disabled', async () => {
      setSetting('notification_settings', JSON.stringify({ pluginAutoUpdateEnabled: true }))
      const fetcher = await writeNpmPlugin()
      const autoUpdate = vi.fn().mockResolvedValue({ status: 'updated' })
      const checker = new PluginUpdateChecker({
        configDirectory,
        notifications,
        logger,
        fetcher,
        autoUpdate,
        isEnabled: (pluginId) => pluginId !== 'auto-plugin',
      })

      await checker.checkUpdates()

      expect(autoUpdate).not.toHaveBeenCalled()
    })

    it('reinstalls an outdated plugin and emits progress then success notifications', async () => {
      setSetting('notification_settings', JSON.stringify({ pluginAutoUpdateEnabled: true }))
      const fetcher = await writeNpmPlugin()
      const autoUpdate = vi.fn().mockResolvedValue({ status: 'updated' })
      const emitSpy = vi.spyOn(notifications, 'emit')
      const checker = new PluginUpdateChecker({ configDirectory, notifications, logger, fetcher, autoUpdate })

      await checker.checkUpdates()

      expect(autoUpdate).toHaveBeenCalledWith('auto-plugin')
      expect(emitSpy).toHaveBeenCalledTimes(3)
      expect(emitSpy.mock.calls[0]?.[1]).toMatchObject({
        title: { en: 'Update available: Auto Plugin', fr: 'Mise à jour disponible : Auto Plugin' },
        level: 'info',
      })
      expect(emitSpy.mock.calls[1]?.[1]).toMatchObject({
        title: { en: 'Updating plugin: Auto Plugin', fr: 'Mise à jour du plugin en cours : Auto Plugin' },
        level: 'info',
      })
      expect(emitSpy.mock.calls[2]?.[1]).toMatchObject({
        title: { en: 'Plugin updated: Auto Plugin', fr: 'Plugin mis à jour : Auto Plugin' },
        level: 'success',
      })
    })

    it('only attempts the auto-update once per update', async () => {
      setSetting('notification_settings', JSON.stringify({ pluginAutoUpdateEnabled: true }))
      const fetcher = await writeNpmPlugin()
      const autoUpdate = vi.fn().mockResolvedValue({ status: 'updated' })
      const checker = new PluginUpdateChecker({ configDirectory, notifications, logger, fetcher, autoUpdate })

      await checker.checkUpdates()
      await checker.checkUpdates()

      expect(autoUpdate).toHaveBeenCalledTimes(1)
    })

    it('emits an error notification when the auto-update fails and retries once', async () => {
      setSetting('notification_settings', JSON.stringify({ pluginAutoUpdateEnabled: true }))
      const fetcher = await writeNpmPlugin()
      const autoUpdate = vi.fn().mockRejectedValue(new Error('build failed'))
      const emitSpy = vi.spyOn(notifications, 'emit')
      const checker = new PluginUpdateChecker({ configDirectory, notifications, logger, fetcher, autoUpdate })

      await checker.checkUpdates()

      expect(emitSpy).toHaveBeenCalledWith(
        'openfox',
        expect.objectContaining({
          title: { en: 'Plugin update failed: Auto Plugin', fr: 'Échec de la mise à jour : Auto Plugin' },
          level: 'error',
        }),
      )
      expect(emitSpy.mock.calls.some((call) => (call[1] as { level?: string }).level === 'success')).toBe(false)

      await checker.checkUpdates()
      await checker.checkUpdates()
      expect(autoUpdate).toHaveBeenCalledTimes(2)
    })

    it('treats a plugin that fails to load after update as a failure', async () => {
      setSetting('notification_settings', JSON.stringify({ pluginAutoUpdateEnabled: true }))
      const fetcher = await writeNpmPlugin()
      const autoUpdate = vi.fn().mockResolvedValue({ status: 'failed', error: 'module not found' })
      const emitSpy = vi.spyOn(notifications, 'emit')
      const checker = new PluginUpdateChecker({ configDirectory, notifications, logger, fetcher, autoUpdate })

      await checker.checkUpdates()

      expect(emitSpy).toHaveBeenCalledWith('openfox', expect.objectContaining({ level: 'error' }))
    })

    it('does not notify a failure when the plugin was skipped', async () => {
      setSetting('notification_settings', JSON.stringify({ pluginAutoUpdateEnabled: true }))
      const fetcher = await writeNpmPlugin()
      const autoUpdate = vi.fn().mockResolvedValue({ status: 'skipped' })
      const emitSpy = vi.spyOn(notifications, 'emit')
      const checker = new PluginUpdateChecker({ configDirectory, notifications, logger, fetcher, autoUpdate })

      await checker.checkUpdates()

      expect(emitSpy.mock.calls.filter((call) => (call[1] as { level?: string }).level !== 'info')).toHaveLength(0)
    })
  })
})
