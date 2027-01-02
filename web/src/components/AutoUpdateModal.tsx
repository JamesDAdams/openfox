import { useState, useEffect, useCallback, useRef } from 'react'
import { Modal } from './shared/Modal'
import { authFetch } from '../lib/api'
import { appUrl } from '../lib/basePath'
import { useT } from '../hooks/useT'
import { getStoredLastVersion, stampPreviousVersion } from '../lib/versionTracking'
import { reloadWithFreshAssets } from '../lib/pwa-reload'

type ModalState = 'ready' | 'updating' | 'failed' | 'restarting' | 'restartFailed'

interface AutoUpdateModalProps {
  isOpen: boolean
  onClose: () => void
  versionInfo: { current: string; latest: string; channel?: string } | null
  channel?: string
  registry?: 'npm' | 'github'
}

const POLL_INTERVAL_MS = 1_000
const POLL_TIMEOUT_MS = 30_000
/** Background install (npm -g, several minutes): poll far longer before giving up. */
const BACKGROUND_UPDATE_POLL_TIMEOUT_MS = 10 * 60_000

function FallbackPanel({
  message,
  command,
  hint,
}: {
  message: string | null
  command: string
  hint: { en: string; fr: string }
}) {
  const t = useT()
  return (
    <div className="flex flex-col gap-3 mt-2">
      <div className="flex items-center gap-2 px-3 py-2 bg-accent-danger/10 border border-accent-danger/30 rounded text-xs">
        <span>⚠️</span>
        <p className="text-text-secondary">{message}</p>
      </div>
      <div className="bg-bg-tertiary rounded px-3 py-2 text-xs font-mono text-text-secondary">{command}</div>
      <p className="text-xs text-text-muted">{t(hint)}</p>
    </div>
  )
}

export function AutoUpdateModal({
  isOpen,
  onClose,
  versionInfo,
  channel: propChannel,
  registry: propRegistry,
}: AutoUpdateModalProps) {
  const t = useT()
  const [state, setState] = useState<ModalState>('ready')
  const [progressDots, setProgressDots] = useState('')
  const [modalVersionInfo, setModalVersionInfo] = useState(versionInfo)
  const [activeChannel, setActiveChannel] = useState<string | null>(propChannel ?? versionInfo?.channel ?? null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const isDev = import.meta.env.DEV

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pollStartedAtRef = useRef<number | null>(null)
  const mountedRef = useRef(true)
  // Latest versionInfo prop, readable from the open-time effect without making
  // it a dependency (the prop is recreated on parent renders; refetching on
  // identity change would be wasted /check traffic).
  const versionInfoRef = useRef(versionInfo)
  versionInfoRef.current = versionInfo
  const modalVersionInfoRef = useRef(modalVersionInfo)
  modalVersionInfoRef.current = modalVersionInfo

  // Fetch /check on every open with force=true: the real current/latest
  // versions. A parent-provided versionInfo can be stale (store checked before
  // a release was published), so the fresh response always wins over it — the
  // modal must never show the installed version as the latest one.
  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    void (async () => {
      try {
        const params = new URLSearchParams({ force: 'true' })
        if (propChannel) params.set('channel', propChannel)
        if (propRegistry) params.set('registry', propRegistry)
        const res = await fetch(appUrl(`/api/auto-update/check?${params.toString()}`))
        const data = (await res.json()) as { current?: string; latest?: string; channel?: string }
        if (cancelled) return
        if (data.channel) setActiveChannel(data.channel)
        if (data.current && data.latest) {
          setModalVersionInfo({ current: data.current, latest: data.latest, channel: data.channel })
        }
      } catch {
        // Keep whatever versionInfo the caller had; /check retries on next open.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [isOpen, propChannel, propRegistry])

  useEffect(() => {
    if (!isOpen || (state !== 'updating' && state !== 'restarting')) return
    const dots = setInterval(() => {
      setProgressDots((d) => (d.length >= 3 ? '' : d + '.'))
    }, 400)
    return () => clearInterval(dots)
  }, [isOpen, state])

  const clearPoll = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }
    pollStartedAtRef.current = null
  }, [])

  const enterRestartFailed = useCallback((message: string) => {
    setErrorMessage(message)
    setState('restartFailed')
  }, [])

  // Announce a successfully applied update. Deliberately deferred until the
  // new version is confirmed running (right before reload) so the success
  // banner/changelog never fire for a version that is not live yet.
  const markUpdateApplied = useCallback((version: string) => {
    // Pin the pre-update version as the trim boundary. The last observed
    // version is the reliable source; the version reported at modal open is a
    // fallback. Guard against mistaking the freshly installed version for the
    // previous one, since a reloaded window may already report it.
    const previous = getStoredLastVersion() ?? versionInfoRef.current?.current ?? null
    if (previous && previous !== version) stampPreviousVersion(previous)
    localStorage.setItem('openfox_updated_to', version)
    localStorage.setItem('update_pending', 'true')
  }, [])

  // The server restarts itself once `openfox update` succeeds, so the modal
  // only waits for the new version to answer before reloading the page.
  const waitForRestart = useCallback(
    // installedVersion null: the update is still running in the background, so
    // the target version is not known yet — wait for `current` to move off the
    // version running when the modal opened.
    async (installedVersion: string | null) => {
      setState('restarting')
      setErrorMessage(null)
      clearPoll()

      const startVersion = installedVersion ?? modalVersionInfoRef.current?.current ?? null
      const pollTimeout = installedVersion === null ? BACKGROUND_UPDATE_POLL_TIMEOUT_MS : POLL_TIMEOUT_MS
      pollStartedAtRef.current = Date.now()

      const tick = async (): Promise<void> => {
        if (!mountedRef.current) {
          clearPoll()
          return
        }

        const startedAt = pollStartedAtRef.current
        if (startedAt !== null && Date.now() - startedAt >= pollTimeout) {
          clearPoll()
          enterRestartFailed(
            t({
              en: 'OpenFox could not be reached after restart within 30 seconds. Please restart OpenFox manually.',
              fr: 'OpenFox est resté injoignable pendant 30 secondes après le redémarrage. Veuillez redémarrer OpenFox manuellement.',
            }),
          )
          return
        }

        try {
          // Intentionally raw `fetch` (not `authFetch`): during the restart window
          // the server may be down or the session token may have been invalidated
          // by the reload, so we don't want to fail the poll on auth/transport
          // errors. /api/auto-update/check is in the publicPaths allowlist.
          const res = await fetch(appUrl('/api/auto-update/check?force=true'))
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          const data = (await res.json()) as { current: string; latest: string }
          const arrived = installedVersion !== null ? data.current === installedVersion : data.current !== startVersion
          if (arrived) {
            clearPoll()
            markUpdateApplied(data.current)
            void reloadWithFreshAssets()
            return
          }
        } catch {
          // Tolerate network errors during the restart window.
        }

        if (!mountedRef.current) {
          clearPoll()
          return
        }

        pollTimerRef.current = setTimeout(() => {
          void tick()
        }, POLL_INTERVAL_MS)
      }

      pollTimerRef.current = setTimeout(() => {
        void tick()
      }, POLL_INTERVAL_MS)
    },
    [clearPoll, enterRestartFailed, markUpdateApplied, t],
  )

  const handleUpdate = useCallback(async () => {
    setState('updating')
    setErrorMessage(null)

    try {
      const channelToSend = activeChannel ?? propChannel
      const payload: Record<string, string> = {}
      if (channelToSend) payload['channel'] = channelToSend
      if (propRegistry) payload['registry'] = propRegistry
      const res = await authFetch('/api/auto-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = (await res.json()) as {
        success: boolean
        version?: string
        running?: boolean
        error?: string
      }

      if (data.success) {
        // running: the updater outlived the request and finishes on its own.
        void waitForRestart(data.running ? null : (data.version ?? 'unknown'))
      } else {
        setErrorMessage(data.error ?? t({ en: 'Update failed', fr: 'Échec de la mise à jour' }))
        setState('failed')
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : t({ en: 'Update request failed', fr: 'La demande de mise à jour a échoué' }),
      )
      setState('failed')
    }
  }, [waitForRestart, t])

  // Cleanup on unmount
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearPoll()
    }
  }, [clearPoll])

  useEffect(() => {
    if (isOpen) {
      setProgressDots('')
      clearPoll()
      setState('ready')
      setErrorMessage(null)
    }
  }, [isOpen, clearPoll])

  const canClose = state !== 'updating' && state !== 'restarting'
  // True when the fresh check answered and nothing newer than the running
  // build exists — the modal then states it instead of inviting an update to
  // the version already installed.
  const latestKnown = modalVersionInfo !== null && modalVersionInfo.latest !== 'unknown'
  const upToDate = latestKnown && modalVersionInfo.latest === modalVersionInfo.current

  const formatVersion = (version: string) => {
    if (isDev) {
      return version.replace(/-dev$/, '')
    }
    return version
  }

  const title =
    state === 'failed'
      ? t({ en: 'Update Failed', fr: 'Échec de la mise à jour' })
      : state === 'restarting'
        ? t({ en: 'Restarting…', fr: 'Redémarrage…' })
        : state === 'restartFailed'
          ? t({ en: 'Restart Not Confirmed', fr: 'Redémarrage non confirmé' })
          : isDev
            ? t({ en: 'New OpenFox (dev) version available', fr: 'Nouvelle version OpenFox (dev) disponible' })
            : t({ en: 'New OpenFox version available', fr: 'Nouvelle version d’OpenFox disponible' })

  return (
    <Modal
      isOpen={isOpen}
      onClose={canClose ? onClose : undefined}
      title={title}
      size="md"
      closeOnBackdropClick={canClose}
      showCloseButton={canClose}
      footer={
        <div className="flex flex-col gap-2">
          {state === 'ready' && latestKnown && !upToDate && (
            <button
              onClick={handleUpdate}
              className="w-full px-3 py-2 text-sm rounded bg-accent-primary hover:brightness-110 transition-all text-white font-medium"
            >
              {t({ en: 'Update OpenFox', fr: 'Mettre à jour OpenFox' })}
            </button>
          )}

          {state === 'ready' && upToDate && (
            <button
              onClick={onClose}
              className="w-full px-3 py-2 text-sm rounded bg-bg-tertiary hover:bg-bg-secondary transition-colors text-text-primary font-medium"
            >
              {t({ en: 'Close', fr: 'Fermer' })}
            </button>
          )}

          {(state === 'failed' || state === 'restartFailed') && (
            <button
              onClick={onClose}
              className="w-full px-3 py-2 text-sm rounded bg-bg-tertiary hover:bg-bg-secondary transition-colors text-text-primary font-medium"
            >
              {t({ en: 'Close', fr: 'Fermer' })}
            </button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {modalVersionInfo && (
          <div className="flex justify-between text-sm">
            <span className="text-text-muted">{t({ en: 'Current version', fr: 'Version actuelle' })}</span>
            <span className="text-text-primary font-mono">{formatVersion(modalVersionInfo.current)}</span>
          </div>
        )}
        {modalVersionInfo && (
          <div className="flex justify-between text-sm pb-2">
            <span className="text-text-muted">{t({ en: 'Latest version', fr: 'Dernière version' })}</span>
            <span className="text-accent-primary font-mono font-semibold">
              {latestKnown ? modalVersionInfo.latest : t({ en: 'Could not check', fr: 'Vérification impossible' })}
            </span>
          </div>
        )}

        {(activeChannel === 'pre-release' || propChannel === 'pre-release') && (
          <div className="p-3 rounded bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
            <div className="font-semibold mb-1">{t({ en: 'Pre-release channel', fr: 'Canal pre-release' })}</div>
            <div>
              {t({
                en: 'Warning: this branch may be unstable. If you encounter any problems following an update, please report them on Git so we can fix them before the release is shipped.',
                fr: 'Attention : cette branche peut être instable. Si vous rencontrez des problèmes suite à une mise à jour, merci de faire un retour sur Git pour que l’on corrige avant que la version soit livrée.',
              })}
            </div>
          </div>
        )}

        {(activeChannel === 'dev' || propChannel === 'dev') && (
          <div className="p-3 rounded bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
            <div className="font-semibold mb-1">{t({ en: 'Development channel', fr: 'Canal de développement' })}</div>
            <div>
              {t({
                en: 'Warning: this branch is even less stable because tests are not guaranteed.',
                fr: 'Attention : cette branche est encore moins stable car les tests ne sont pas garantis.',
              })}
            </div>
          </div>
        )}

        {state === 'ready' && upToDate && (
          <div className="text-xs text-text-muted px-1">
            {t({
              en: 'You are already running the latest version of OpenFox.',
              fr: 'Vous utilisez déjà la dernière version d’OpenFox.',
            })}
          </div>
        )}

        {state === 'ready' && !upToDate && (
          <div className="text-xs text-text-muted flex items-center gap-1.5 px-1">
            <span aria-hidden="true">{t({ en: '🛡️', fr: '🛡️' })}</span>
            <span>
              {t({
                en: 'A backup of your configuration and database will be created before updating.',
                fr: 'Une sauvegarde de votre configuration et base de données sera créée avant la mise à jour.',
              })}
            </span>
          </div>
        )}

        {(state === 'updating' || state === 'restarting') && (
          <div className="flex flex-col gap-2 mt-2">
            <div className="h-1.5 bg-bg-tertiary rounded-full overflow-hidden">
              <div className="h-full bg-accent-primary animate-pulse w-full" />
            </div>
            <p className="text-xs text-text-muted text-center">
              {state === 'restarting'
                ? t({ en: 'Restarting', fr: 'Redémarrage' })
                : t({ en: 'Updating', fr: 'Mise à jour' })}
              {progressDots}
            </p>
          </div>
        )}

        {state === 'failed' && (
          <FallbackPanel
            message={errorMessage}
            command="openfox update"
            hint={{
              en: 'Run this command in your terminal to complete the update.',
              fr: 'Exécutez cette commande dans votre terminal pour terminer la mise à jour.',
            }}
          />
        )}

        {state === 'restartFailed' && (
          <FallbackPanel
            message={errorMessage}
            command="openfox"
            hint={{
              en: 'Run this command in your terminal to restart OpenFox.',
              fr: 'Exécutez cette commande dans votre terminal pour redémarrer OpenFox.',
            }}
          />
        )}
      </div>
    </Modal>
  )
}
