import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { OpenFoxUpdateChecker, resolveUpdateCheckIntervalMs, UPDATE_CHECK_INTERVALS } from './update-checker.js'
import type { NotificationService } from './plugins/notifications.js'
import type { VersionCheckResult } from './routes/auto-update.js'

const mockCheckForUpdateVersion = vi.fn<(channel?: string, force?: boolean) => Promise<VersionCheckResult>>()

vi.mock('./routes/auto-update.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./routes/auto-update.js')>()
  return { ...actual, checkForUpdateVersion: (...args: [string?, boolean?]) => mockCheckForUpdateVersion(...args) }
})

function result(latest: string, isUpdateAvailable: boolean): VersionCheckResult {
  return { current: '3.0.3', latest, isUpdateAvailable, channel: 'stable', registry: 'npm' }
}

describe('OpenFoxUpdateChecker', () => {
  const emit = vi.fn()
  const notifications = { emit } as unknown as NotificationService
  let checker: OpenFoxUpdateChecker

  beforeEach(() => {
    emit.mockReset()
    mockCheckForUpdateVersion.mockReset()
    vi.useFakeTimers()
    checker = new OpenFoxUpdateChecker(notifications)
  })

  afterEach(() => {
    checker.stop()
    vi.useRealTimers()
  })

  it('maps every interval option to milliseconds', () => {
    expect(UPDATE_CHECK_INTERVALS).toEqual({
      '5m': 300_000,
      '30m': 1_800_000,
      '1h': 3_600_000,
      '3h': 10_800_000,
      '6h': 21_600_000,
      '12h': 43_200_000,
      '24h': 86_400_000,
    })
    expect(resolveUpdateCheckIntervalMs('5m')).toBe(300_000)
    expect(resolveUpdateCheckIntervalMs('24h')).toBe(86_400_000)
    expect(resolveUpdateCheckIntervalMs(null)).toBe(3_600_000)
    expect(resolveUpdateCheckIntervalMs('garbage')).toBe(3_600_000)
  })

  it('checks immediately on start and notifies once per available version', async () => {
    mockCheckForUpdateVersion.mockResolvedValue(result('3.5.0', true))
    checker.start()
    await vi.waitFor(() => expect(emit).toHaveBeenCalledTimes(1))

    expect(emit).toHaveBeenCalledWith(
      'openfox',
      expect.objectContaining({
        title: { en: 'OpenFox update available: v3.5.0', fr: 'Mise à jour OpenFox disponible : v3.5.0' },
        actions: [expect.objectContaining({ onActivate: { kind: 'openSettings', tab: 'advanced' } })],
      }),
    )

    // Same version checked again: no duplicate notification.
    await checker.check()
    expect(emit).toHaveBeenCalledTimes(1)

    // A newer version notifies again.
    mockCheckForUpdateVersion.mockResolvedValue(result('3.6.0', true))
    await checker.check()
    expect(emit).toHaveBeenCalledTimes(2)
  })

  it('does not notify when already up to date', async () => {
    mockCheckForUpdateVersion.mockResolvedValue(result('3.0.3', false))
    await checker.check()
    expect(emit).not.toHaveBeenCalled()
  })

  it('re-checks only once the configured interval elapsed', async () => {
    mockCheckForUpdateVersion.mockResolvedValue(result('3.0.3', false))
    checker.start()
    await vi.waitFor(() => expect(mockCheckForUpdateVersion).toHaveBeenCalledTimes(1))

    vi.advanceTimersByTime(30 * 60_000)
    expect(mockCheckForUpdateVersion).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(31 * 60_000)
    expect(mockCheckForUpdateVersion).toHaveBeenCalledTimes(2)
  })
})
