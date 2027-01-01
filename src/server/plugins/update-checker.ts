import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { NotificationService } from './notifications.js'
import type { HookLogger } from './hooks.js'
import { getSetting } from '../db/settings.js'
import { buildProxyEnv } from '../utils/shell.js'
import { parsePluginUpdateSettings, type PluginUpdateSettings } from '../../shared/plugin-update-settings.js'

const execFileP = promisify(execFile)

const PLUGINS_ACTION_LABEL = { en: 'Plugins', fr: 'Plugins' }
const PLUGINS_ACTION = { kind: 'openPanel', panelId: 'plugins' } as const
const MAX_AUTO_UPDATE_ATTEMPTS = 2

export interface PluginUpdateCheckerOptions {
  configDirectory: string
  notifications: NotificationService
  logger: HookLogger
  fetcher?: typeof fetch
  autoUpdate?: (pluginId: string) => Promise<PluginAutoUpdateResult>
  isEnabled?: (pluginId: string) => boolean
}

export interface CheckUpdatesOptions {
  /** Run the auto-update path for outdated plugins (default: true). */
  autoApply?: boolean
}

export type PluginAutoUpdateResult =
  { status: 'updated' } | { status: 'skipped' } | { status: 'failed'; error?: string }

export interface PluginUpdateInfo {
  packageName: string
  displayName: string
  currentVersion?: string
  latestVersion?: string
  updateAvailable: boolean
}

export class PluginUpdateChecker {
  private timer: NodeJS.Timeout | null = null
  private readonly notifiedUpdates = new Set<string>()
  private readonly autoUpdated = new Set<string>()
  private readonly autoUpdateAttempts = new Map<string, number>()
  private readonly configDirectory: string
  private readonly notifications: NotificationService
  private readonly logger: HookLogger
  private readonly fetcher: typeof fetch
  private readonly autoUpdate: ((pluginId: string) => Promise<PluginAutoUpdateResult>) | undefined
  private readonly isEnabled: ((pluginId: string) => boolean) | undefined

  constructor(options: PluginUpdateCheckerOptions) {
    this.configDirectory = options.configDirectory
    this.notifications = options.notifications
    this.logger = options.logger
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    this.autoUpdate = options.autoUpdate
    this.isEnabled = options.isEnabled
  }

  start(): void {
    this.stop()
    const settings = this.getSettings()
    if (!settings.pluginUpdateNotificationEnabled && !settings.pluginAutoUpdateEnabled) return

    void this.checkUpdates()

    const intervalMs = this.getIntervalMs(settings.pluginUpdateCheckInterval)
    if (intervalMs) {
      this.timer = setInterval(() => {
        void this.checkUpdates()
      }, intervalMs)
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  getIntervalMs(interval: string): number | null {
    switch (interval) {
      case '1h':
        return 3_600_000
      case '6h':
        return 21_600_000
      case '24h':
        return 86_400_000
      case 'startup':
      default:
        return null
    }
  }

  getSettings(): PluginUpdateSettings {
    return parsePluginUpdateSettings(getSetting('notification_settings'))
  }

  async checkUpdates(options: CheckUpdatesOptions = {}): Promise<PluginUpdateInfo[]> {
    const pluginsDir = join(this.configDirectory, 'plugins')
    const packageDirs = await this.discoverPluginDirectories(pluginsDir)
    const results: PluginUpdateInfo[] = []
    const settings = this.getSettings()
    const autoApply = options.autoApply !== false && settings.pluginAutoUpdateEnabled

    for (const packageDir of packageDirs) {
      try {
        const manifestRaw = await readFile(join(packageDir, 'package.json'), 'utf8').catch(() => null)
        if (!manifestRaw) continue
        const manifest = JSON.parse(manifestRaw) as {
          name?: string
          version?: string
          openfox?: { displayName?: string }
        }
        const packageName = manifest.name
        if (!packageName) continue
        const displayName = manifest.openfox?.displayName ?? manifest.name ?? packageName
        const currentVersion = manifest.version

        const isGit = await stat(join(packageDir, '.git')).catch(() => null)
        const update = isGit?.isDirectory()
          ? await this.checkGitUpdate(packageDir, packageName, displayName, currentVersion)
          : currentVersion
            ? await this.checkNpmUpdate(packageName, displayName, currentVersion)
            : null
        if (!update) continue
        results.push(update)
        if (!update.updateAvailable) continue
        this.notifyUpdate(update)
        // A disabled plugin is not auto-updated: reinstalling it would re-enable it.
        if (autoApply && this.isEnabled?.(packageName) !== false) await this.runAutoUpdate(update)
      } catch (err) {
        this.logger.debug('Failed to check plugin update', { plugin: packageDir, error: String(err) })
      }
    }

    return results
  }

  private async discoverPluginDirectories(pluginsDir: string): Promise<string[]> {
    const roots = [pluginsDir, join(pluginsDir, 'node_modules')]
    const directories: string[] = []
    const seen = new Set<string>()

    for (const root of roots) {
      let entries
      try {
        entries = await readdir(root, { withFileTypes: true })
      } catch {
        continue
      }

      for (const entry of entries) {
        if (entry.name.startsWith('.') || (root === pluginsDir && entry.name === 'node_modules')) continue
        const entryPath = join(root, entry.name)
        const isDirectory =
          entry.isDirectory() ||
          (entry.isSymbolicLink() && (await stat(entryPath).catch(() => undefined))?.isDirectory())
        if (!isDirectory) continue

        if (entry.name.startsWith('@')) {
          const scoped = await readdir(entryPath, { withFileTypes: true }).catch(() => [])
          for (const child of scoped) {
            if (child.name.startsWith('.')) continue
            const childPath = join(entryPath, child.name)
            const childIsDirectory =
              child.isDirectory() ||
              (child.isSymbolicLink() && (await stat(childPath).catch(() => undefined))?.isDirectory())
            if (childIsDirectory && !seen.has(childPath)) {
              seen.add(childPath)
              directories.push(childPath)
            }
          }
        } else if (!seen.has(entryPath)) {
          seen.add(entryPath)
          directories.push(entryPath)
        }
      }
    }

    return directories
  }

  private async checkGitUpdate(
    packageDir: string,
    packageName: string,
    displayName: string,
    currentVersion?: string,
  ): Promise<PluginUpdateInfo | null> {
    try {
      const { stdout: localHead } = await execFileP('git', ['-C', packageDir, 'rev-parse', 'HEAD'], { timeout: 5000 })
      const cleanLocal = localHead.trim()

      const { stdout: remoteOut } = await execFileP('git', ['-C', packageDir, 'ls-remote', 'origin', 'HEAD'], {
        timeout: 10000,
        env: { ...process.env, ...(await buildProxyEnv()) },
      })
      const remoteMatch = remoteOut.match(/^([0-9a-fA-F]{40})\s+/m)
      if (!remoteMatch) return null

      const cleanRemote = remoteMatch[1]!
      const updateAvailable = cleanLocal !== cleanRemote

      return {
        packageName,
        displayName,
        currentVersion: currentVersion ?? cleanLocal.slice(0, 7),
        latestVersion: cleanRemote.slice(0, 7),
        updateAvailable,
      }
    } catch {
      return null
    }
  }

  private async checkNpmUpdate(
    packageName: string,
    displayName: string,
    currentVersion: string,
  ): Promise<PluginUpdateInfo | null> {
    try {
      const url = `https://registry.npmjs.org/${encodeURIComponent(packageName)}/latest`
      const res = await this.fetcher(url, { signal: AbortSignal.timeout(5000) })
      if (!res.ok) return null
      const data = (await res.json()) as { version?: string }
      if (!data.version) return null
      const updateAvailable = data.version !== currentVersion
      return {
        packageName,
        displayName,
        currentVersion,
        latestVersion: data.version,
        updateAvailable,
      }
    } catch {
      return null
    }
  }

  private async runAutoUpdate(update: PluginUpdateInfo): Promise<void> {
    if (!this.autoUpdate) return
    const attemptKey = `${update.packageName}:${update.latestVersion ?? 'new'}`
    if (this.autoUpdated.has(attemptKey)) return
    const attempts = this.autoUpdateAttempts.get(attemptKey) ?? 0
    if (attempts >= MAX_AUTO_UPDATE_ATTEMPTS) return
    this.autoUpdateAttempts.set(attemptKey, attempts + 1)

    this.emitNotification(
      {
        en: `Updating plugin: ${update.displayName}`,
        fr: `Mise à jour du plugin en cours : ${update.displayName}`,
      },
      {
        en: `Updating "${update.displayName}" to the latest version…`,
        fr: `Mise à jour de « ${update.displayName} » vers la dernière version…`,
      },
      'info',
    )

    try {
      const result = await this.autoUpdate(update.packageName)
      if (result.status === 'skipped') return
      if (result.status === 'failed') {
        throw new Error(result.error ?? 'Plugin did not load after update')
      }
      this.autoUpdated.add(attemptKey)
      this.emitNotification(
        {
          en: `Plugin updated: ${update.displayName}`,
          fr: `Plugin mis à jour : ${update.displayName}`,
        },
        {
          en: `"${update.displayName}" was updated to ${update.latestVersion ?? 'the latest version'}.`,
          fr: `« ${update.displayName} » a été mis à jour vers ${update.latestVersion ?? 'la dernière version'}.`,
        },
        'success',
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.logger.warn('Plugin auto-update failed', { plugin: update.packageName, error: message })
      this.emitNotification(
        {
          en: `Plugin update failed: ${update.displayName}`,
          fr: `Échec de la mise à jour : ${update.displayName}`,
        },
        {
          en: `Could not update "${update.displayName}": ${message}`,
          fr: `Impossible de mettre à jour « ${update.displayName} » : ${message}`,
        },
        'error',
      )
    }
  }

  private notifyUpdate(update: PluginUpdateInfo): void {
    const notifyKey = `${update.packageName}:${update.latestVersion ?? 'new'}`
    if (this.notifiedUpdates.has(notifyKey)) return
    this.notifiedUpdates.add(notifyKey)

    this.emitNotification(
      {
        en: `Update available: ${update.displayName}`,
        fr: `Mise à jour disponible : ${update.displayName}`,
      },
      {
        en: `A new version of "${update.displayName}" is available.`,
        fr: `Une nouvelle version de « ${update.displayName} » est disponible.`,
      },
      'info',
    )
  }

  private emitNotification(
    title: { en: string; fr: string },
    body: { en: string; fr: string },
    level: 'info' | 'success' | 'error',
  ): void {
    this.notifications.emit('openfox', {
      title,
      body,
      level,
      actions: [{ label: PLUGINS_ACTION_LABEL, onActivate: PLUGINS_ACTION }],
    })
  }
}
