import { getSetting, SETTINGS_KEYS } from './db/settings.js'
import type { NotificationService } from './plugins/notifications.js'
import { checkForUpdateVersion, type VersionCheckResult } from './routes/auto-update.js'
import { logger } from './utils/logger.js'

/** Allowed values for the `update.checkInterval` setting, in milliseconds. */
export const UPDATE_CHECK_INTERVALS: Record<string, number> = {
  '5m': 5 * 60_000,
  '30m': 30 * 60_000,
  '1h': 3_600_000,
  '3h': 3 * 3_600_000,
  '6h': 6 * 3_600_000,
  '12h': 12 * 3_600_000,
  '24h': 24 * 3_600_000,
}

export const DEFAULT_UPDATE_CHECK_INTERVAL = '1h'

/** How often the scheduler wakes to compare the elapsed time with the configured interval. */
const TICK_MS = 60_000

export function resolveUpdateCheckIntervalMs(raw: string | null | undefined): number {
  return (
    UPDATE_CHECK_INTERVALS[raw ?? ''] ??
    UPDATE_CHECK_INTERVALS[DEFAULT_UPDATE_CHECK_INTERVAL] ??
    UPDATE_CHECK_INTERVALS['1h']!
  )
}

/**
 * Periodic OpenFox update checker: runs a version check at startup, then
 * re-checks whenever the interval configured in `update.checkInterval`
 * elapsed. When an update is available it emits an OpenFox notification once
 * per latest version (toast + notification center), with an action opening
 * Settings → Advanced.
 */
export class OpenFoxUpdateChecker {
  private timer: NodeJS.Timeout | null = null
  private lastCheckAt = 0
  private notifiedVersion: string | null = null

  constructor(private readonly notifications: NotificationService) {}

  start(): void {
    this.stop()
    this.lastCheckAt = 0
    // Tick often and compare elapsed time against the configured interval so a
    // changed setting applies without restarting the server.
    this.timer = setInterval(() => {
      const intervalMs = resolveUpdateCheckIntervalMs(getSetting(SETTINGS_KEYS.UPDATE_CHECK_INTERVAL))
      if (Date.now() - this.lastCheckAt >= intervalMs) void this.check()
    }, TICK_MS)
    this.timer.unref?.()
    void this.check()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  async check(): Promise<VersionCheckResult | null> {
    this.lastCheckAt = Date.now()
    try {
      const result = await checkForUpdateVersion(undefined, true)
      if (result.isUpdateAvailable) this.notify(result)
      return result
    } catch (err) {
      logger.warn('[update-checker] Failed to check for OpenFox updates', {
        error: err instanceof Error ? err.message : String(err),
      })
      return null
    }
  }

  private notify(result: VersionCheckResult): void {
    if (this.notifiedVersion === result.latest) return
    this.notifiedVersion = result.latest
    this.notifications.emit('openfox', {
      title: {
        en: `OpenFox update available: v${result.latest}`,
        fr: `Mise à jour OpenFox disponible : v${result.latest}`,
      },
      body: {
        en: `You are running v${result.current}. Open Settings to install v${result.latest}.`,
        fr: `Vous exécutez la v${result.current}. Ouvrez les paramètres pour installer la v${result.latest}.`,
      },
      level: 'info',
      actions: [
        {
          label: { en: 'Open Settings', fr: 'Ouvrir les paramètres' },
          onActivate: { kind: 'openSettings', tab: 'advanced' },
        },
      ],
    })
  }
}
