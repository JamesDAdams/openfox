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

interface DesktopInstalledStatus {
  installed: boolean
  path?: string
  version?: string
}

/**
 * - Inside a browser: checks if OpenFox Desktop is already installed.
 *   - Installed: shows an "Open OpenFox Desktop" button (with optional reinstall).
 *   - Not installed: shows a promo card with a direct install button.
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
  const [installedStatus, setInstalledStatus] = useState<DesktopInstalledStatus | null>(null)
  const [launching, setLaunching] = useState(false)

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

  useEffect(() => {
    if (isDesktop) return
    let cancelled = false
    void fetch(appUrl('/api/auto-update/desktop-status'))
      .then((res) => (res.ok ? (res.json() as Promise<DesktopInstalledStatus>) : null))
      .then((data) => {
        if (!cancelled && data) setInstalledStatus(data)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [isDesktop])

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
      setInstalledStatus({
        installed: true,
        ...(data.version ? { version: data.version } : {}),
        ...(data.installedPath ? { path: data.installedPath } : {}),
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

  const handleLaunchDesktop = async () => {
    setLaunching(true)
    try {
      const res = await fetch(appUrl('/api/auto-update/launch-desktop'), { method: 'POST' })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(
          data.error ??
            t({
              en: 'Failed to open OpenFox Desktop',
              fr: 'Échec de l’ouverture d’OpenFox Desktop',
            }),
        )
      }
    } catch (err) {
      setInstallState({
        status: 'error',
        error:
          err instanceof Error
            ? err.message
            : t({
                en: 'Failed to open OpenFox Desktop',
                fr: 'Échec de l’ouverture d’OpenFox Desktop',
              }),
      })
    } finally {
      setLaunching(false)
    }
  }

  if (!isDesktop || !bridge) {
    const isInstalled = installedStatus?.installed === true
    return (
      <div
        data-testid={isInstalled ? 'openfox-desktop-installed' : 'openfox-desktop-promo'}
        className="p-4 rounded-lg bg-accent-primary/10 border border-accent-primary/25 flex flex-col gap-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-medium text-text-primary">
              {isInstalled
                ? t({ en: 'OpenFox Desktop is installed', fr: 'OpenFox Desktop est installé' })
                : t({ en: 'OpenFox Desktop is now available', fr: 'OpenFox Desktop est maintenant disponible' })}
            </h3>
            <p className="text-xs text-text-muted mt-1">
              {isInstalled
                ? installedStatus.version
                  ? t(
                      {
                        en: 'Installed version: v{{version}}. Launch the native app to manage updates from there.',
                        fr: 'Version installée : v{{version}}. Lancez l’application native pour gérer ses mises à jour.',
                      },
                      { version: installedStatus.version },
                    )
                  : t({
                      en: 'Launch the native app to use OpenFox outside your browser and manage desktop updates.',
                      fr: 'Lancez l’application native pour utiliser OpenFox hors du navigateur et gérer ses mises à jour.',
                    })
                : t({
                    en: 'Run OpenFox in a dedicated native app (macOS, Windows, Linux). It reuses your running OpenFox server automatically or manages its own.',
                    fr: 'Utilisez OpenFox dans une application native dédiée (macOS, Windows, Linux). Elle réutilise votre serveur OpenFox déjà lancé ou gère le sien automatiquement.',
                  })}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isInstalled ? (
              <Button
                variant="primary"
                size="sm"
                className="whitespace-nowrap"
                disabled={launching || installState.status === 'installing'}
                onClick={() => void handleLaunchDesktop()}
              >
                {launching
                  ? t({ en: 'Opening…', fr: 'Ouverture…' })
                  : t({ en: 'Open OpenFox Desktop', fr: 'Ouvrir OpenFox Desktop' })}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                className="whitespace-nowrap"
                disabled={installState.status === 'installing'}
                onClick={() => void handleInstallDesktop()}
              >
                {installState.status === 'installing'
                  ? t({ en: 'Installing…', fr: 'Installation…' })
                  : t({ en: 'Install openfox-desktop', fr: 'Installer openfox-desktop' })}
              </Button>
            )}
          </div>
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
