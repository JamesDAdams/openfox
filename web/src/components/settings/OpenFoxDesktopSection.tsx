import { useEffect, useState } from 'react'
import { useT } from '../../hooks/useT'
import { appUrl } from '../../lib/basePath'
import { Button } from '../shared/Button'
import type { DesktopInfo, DesktopUpdateState } from '../../types/desktop'

export const OPENFOX_DESKTOP_RELEASES_URL = 'https://github.com/JamesDAdams/openfox-desktop/releases/latest'

type DesktopInstallState =
  | { status: 'idle' }
  | { status: 'installing' }
  | { status: 'installed'; version: string; installedPath: string }
  | { status: 'error'; error: string }

/**
 * - Inside a browser: displays an info card promoting OpenFox Desktop with a
 *   button that downloads, installs, and launches it directly via the server.
 * - Inside OpenFox Desktop (Electron): displays the dedicated desktop app
 *   update section wired to `window.openfoxDesktop`.
 */
export function OpenFoxDesktopSection() {
  const t = useT()
  const bridge = typeof window !== 'undefined' ? window.openfoxDesktop : undefined
  const isDesktop = Boolean(bridge?.isDesktop)

  const [info, setInfo] = useState<DesktopInfo | null>(null)
  const [updateState, setUpdateState] = useState<DesktopUpdateState | null>(null)
  const [manuallyChecked, setManuallyChecked] = useState(false)
  const [installState, setInstallState] = useState<DesktopInstallState>({ status: 'idle' })

  useEffect(() => {
    if (!bridge?.isDesktop) return
    let cancelled = false
    void bridge
      .getInfo()
      .then((data) => {
        if (cancelled) return
        setInfo(data)
        setUpdateState(data.updateState)
      })
      .catch(() => undefined)
    const unsubscribe = bridge.onUpdateState((next) => {
      if (!cancelled) setUpdateState(next)
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [bridge])

  const handleInstallDesktop = async () => {
    setInstallState({ status: 'installing' })
    try {
      const res = await fetch(appUrl('/api/auto-update/install-desktop'), { method: 'POST' })
      const data = (await res.json()) as {
        success?: boolean
        version?: string
        installedPath?: string
        error?: string
      }
      if (!res.ok || !data.success) {
        throw new Error(
          data.error ??
            t({
              en: 'Failed to install OpenFox Desktop',
              fr: 'Échec de l’installation d’OpenFox Desktop',
            }),
        )
      }
      setInstallState({
        status: 'installed',
        version: data.version ?? '',
        installedPath: data.installedPath ?? '',
      })
    } catch (err) {
      setInstallState({
        status: 'error',
        error:
          err instanceof Error
            ? err.message
            : t({
                en: 'Failed to install OpenFox Desktop',
                fr: 'Échec de l’installation d’OpenFox Desktop',
              }),
      })
    }
  }

  if (!isDesktop || !bridge) {
    return (
      <div
        data-testid="openfox-desktop-promo"
        className="p-4 rounded-lg bg-accent-primary/10 border border-accent-primary/25 flex flex-col gap-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-medium text-text-primary">
              {t({ en: 'OpenFox Desktop is now available', fr: 'OpenFox Desktop est maintenant disponible' })}
            </h3>
            <p className="text-xs text-text-muted mt-1">
              {t({
                en: 'Run OpenFox in a dedicated native app (macOS, Windows, Linux). It reuses your running OpenFox server automatically or manages its own.',
                fr: 'Utilisez OpenFox dans une application native dédiée (macOS, Windows, Linux). Elle réutilise votre serveur OpenFox déjà lancé ou gère le sien automatiquement.',
              })}
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            className="shrink-0 whitespace-nowrap"
            disabled={installState.status === 'installing'}
            onClick={() => void handleInstallDesktop()}
          >
            {installState.status === 'installing'
              ? t({ en: 'Installing…', fr: 'Installation…' })
              : installState.status === 'installed'
                ? t({ en: 'Reinstall openfox-desktop', fr: 'Réinstaller openfox-desktop' })
                : t({ en: 'Install openfox-desktop', fr: 'Installer openfox-desktop' })}
          </Button>
        </div>
        {installState.status === 'installed' && (
          <p className="text-xs text-accent-success">
            {installState.version
              ? t(
                  {
                    en: 'OpenFox Desktop v{{version}} installed and launched.',
                    fr: 'OpenFox Desktop v{{version}} installé et lancé.',
                  },
                  { version: installState.version },
                )
              : t({
                  en: 'OpenFox Desktop installed and launched.',
                  fr: 'OpenFox Desktop installé et lancé.',
                })}
          </p>
        )}
        {installState.status === 'error' && (
          <p className="text-xs text-accent-error">
            {installState.error}{' '}
            <a
              href={OPENFOX_DESKTOP_RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-text-primary"
            >
              {t({ en: 'Download manually', fr: 'Télécharger manuellement' })}
            </a>
          </p>
        )}
      </div>
    )
  }

  const status = updateState?.status ?? 'idle'
  const currentVersion = updateState?.currentVersion ?? info?.version ?? null

  const handleCheck = async () => {
    setManuallyChecked(true)
    const next = await bridge.checkForUpdates()
    setUpdateState(next)
  }

  const handleDownload = async () => {
    const next = await bridge.downloadUpdate()
    setUpdateState(next)
  }

  return (
    <div data-testid="openfox-desktop-updater">
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <h3 className="text-sm font-medium text-text-primary">
          {status === 'available' || status === 'downloaded' ? (
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-accent-primary mr-1.5 align-middle" />
          ) : null}
          {t({ en: 'OpenFox Desktop', fr: 'OpenFox Desktop' })}
        </h3>
        {info ? (
          <span className="text-[10px] px-1.5 py-0.5 rounded border border-border text-text-muted">
            {info.managedServer
              ? t({ en: 'Managed server', fr: 'Serveur géré' })
              : t({ en: 'Attached server', fr: 'Serveur existant' })}
          </span>
        ) : null}
      </div>
      <p className="text-sm text-text-muted mb-4">
        {currentVersion ? (
          <>
            {t({ en: 'Desktop version:', fr: 'Version desktop :' })}{' '}
            <span className="font-mono">{`v${currentVersion}`}</span>
          </>
        ) : (
          t({
            en: 'Check for updates to the OpenFox Desktop application.',
            fr: 'Vérifiez les mises à jour de l’application OpenFox Desktop.',
          })
        )}
      </p>
      <div className="flex items-center gap-3 flex-wrap">
        <Button
          variant="secondary"
          disabled={status === 'checking' || status === 'downloading'}
          onClick={() => void handleCheck()}
        >
          {status === 'checking'
            ? t({ en: 'Checking…', fr: 'Vérification…' })
            : t({ en: 'Check for Desktop Updates', fr: 'Vérifier les mises à jour desktop' })}
        </Button>
        {manuallyChecked && status === 'upToDate' && (
          <span className="text-sm text-text-muted">{t({ en: 'Up to date', fr: 'À jour' })}</span>
        )}
        {status === 'available' && (
          <Button variant="primary" size="sm" onClick={() => void handleDownload()}>
            {t(
              { en: 'Download v{{version}}', fr: 'Télécharger la v{{version}}' },
              { version: updateState?.version ?? '' },
            )}
          </Button>
        )}
        {status === 'downloading' && (
          <span className="text-sm text-text-muted">
            {t(
              { en: 'Downloading… {{percent}}%', fr: 'Téléchargement… {{percent}} %' },
              { percent: String(updateState?.percent ?? 0) },
            )}
          </span>
        )}
        {status === 'downloaded' && (
          <Button variant="primary" size="sm" onClick={() => void bridge.installUpdate()}>
            {t(
              { en: 'Install v{{version}} & Restart', fr: 'Installer la v{{version}} et redémarrer' },
              { version: updateState?.version ?? '' },
            )}
          </Button>
        )}
        {status === 'error' && (
          <span className="text-sm text-accent-error">
            {updateState?.error ?? t({ en: 'Desktop update check failed', fr: 'Échec de la vérification desktop' })}
          </span>
        )}
      </div>
    </div>
  )
}
