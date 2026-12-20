import { access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { APM_CHECK_INTERVAL_MS, type ApmScope } from '../../shared/apm.js'
import type { NotificationService } from '../plugins/notifications.js'
import { listProjects } from '../db/projects.js'
import { logger } from '../utils/logger.js'
import { checkApmOutdated, getApmScopePaths, getApmStatus, updateApmPackages } from './cli.js'
import { getApmAutoUpdate, scopeCacheKey } from './state.js'

const TICK_MS = 60_000

async function fileExists(target: string): Promise<boolean> {
  try {
    await access(target, constants.R_OK)
    return true
  } catch {
    return false
  }
}

export interface ApmUpdateCheckerOptions {
  notifications?: NotificationService | undefined
  intervalMs?: number | undefined
  onScopeUpdated?: ((scope: ApmScope, workdir?: string) => Promise<void>) | undefined
  onStatusChanged?: ((scope: ApmScope, workdir?: string) => Promise<void>) | undefined
}

export class ApmUpdateChecker {
  private timer: NodeJS.Timeout | null = null
  private lastCheckAt = 0
  private running = false
  private readonly notifiedFingerprints = new Map<string, string>()
  private readonly intervalMs: number

  constructor(private readonly options: ApmUpdateCheckerOptions = {}) {
    this.intervalMs = options.intervalMs ?? APM_CHECK_INTERVAL_MS
  }

  start(): void {
    this.stop()
    this.lastCheckAt = Date.now()
    this.timer = setInterval(() => {
      if (Date.now() - this.lastCheckAt >= this.intervalMs) {
        void this.checkAll()
      }
    }, TICK_MS)
    this.timer.unref?.()
    // Run an initial check shortly after startup without blocking boot.
    void this.checkAll()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  async checkAll(): Promise<void> {
    if (this.running) return
    this.running = true
    this.lastCheckAt = Date.now()
    try {
      await this.checkScope('global')

      let projects: Array<{ id: string; name: string; workdir: string }> = []
      try {
        projects = listProjects()
      } catch {
        projects = []
      }

      for (const project of projects) {
        await this.checkScope('project', project.workdir, project.name)
      }
    } catch (err) {
      logger.warn('[apm-update-checker] Failed during scheduled APM check', {
        error: err instanceof Error ? err.message : String(err),
      })
    } finally {
      this.running = false
    }
  }

  private scopeLabel(scope: ApmScope, workdir?: string, projectName?: string): string {
    return scope === 'global' ? 'global' : (projectName ?? workdir ?? 'project')
  }

  private emitScopeNotification(scope: ApmScope, kind: 'available' | 'updated', label: string, detail: string): void {
    this.options.notifications?.emit('openfox', {
      title:
        kind === 'updated'
          ? { en: `APM packages updated (${label})`, fr: `Paquets APM mis à jour (${label})` }
          : { en: `APM updates available (${label})`, fr: `Mises à jour APM disponibles (${label})` },
      body: { en: detail, fr: detail },
      level: 'info',
      ...(scope === 'global'
        ? {
            actions: [
              {
                label: { en: 'Open APM settings', fr: 'Ouvrir les paramètres APM' },
                onActivate: { kind: 'openSettings', tab: 'apm' },
              },
            ],
          }
        : {}),
    })
  }

  async checkScope(scope: ApmScope, workdir?: string, projectName?: string): Promise<void> {
    let lockfilePath: string
    try {
      lockfilePath = getApmScopePaths(scope, workdir).lockfilePath
    } catch {
      return
    }

    if (!(await fileExists(lockfilePath))) return

    const outdated = await checkApmOutdated(scope, workdir)
    if (outdated.error || outdated.outdatedCount === 0) {
      await this.options.onStatusChanged?.(scope, workdir)
      return
    }

    const key = scopeCacheKey(scope, workdir)
    const label = this.scopeLabel(scope, workdir, projectName)

    if (getApmAutoUpdate(scope, workdir)) {
      const updateRes = await updateApmPackages(scope, undefined, workdir)
      if (updateRes.ok) {
        this.notifiedFingerprints.delete(key)
        await this.options.onScopeUpdated?.(scope, workdir)
        await this.options.onStatusChanged?.(scope, workdir)
        const status = await getApmStatus(scope, workdir)
        this.emitScopeNotification(
          scope,
          'updated',
          label,
          `Auto-updated ${outdated.outdatedCount} APM package(s) (${status.dependencies.length} configured).`,
        )
        return
      }
      logger.warn('[apm-update-checker] Auto-update failed', { scope, workdir, error: updateRes.error })
    }

    await this.options.onStatusChanged?.(scope, workdir)

    const fingerprint = outdated.packages
      .filter((p) => p.status === 'outdated')
      .map((p) => `${p.packageKey}:${p.latest ?? 'new'}`)
      .sort()
      .join('|')

    if (this.notifiedFingerprints.get(key) === fingerprint) return
    this.notifiedFingerprints.set(key, fingerprint)

    this.emitScopeNotification(scope, 'available', label, `${outdated.outdatedCount} APM package(s) can be updated.`)
  }
}
