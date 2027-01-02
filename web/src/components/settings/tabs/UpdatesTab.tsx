import { useEffect, useState } from 'react'
import { useT } from '../../../hooks/useT'
import { Button } from '../../shared/Button'
import { Toggle } from '../../shared/Toggle'
import { SETTINGS_KEYS, setSetting } from '../../../lib/resources'
import { useSetting } from '../../../hooks/useSetting'
import { useConfig } from '../../../hooks/useConfig'
import { useUpdateStore } from '../../../stores/update'
import { AutoUpdateModal } from '../../AutoUpdateModal'
import { ChangelogModal } from '../../ChangelogModal'
import { BackupsSection } from '../BackupsSection'
import { UpdateChannelSection } from '../UpdateChannelSection'
import { OpenFoxDesktopSection } from '../OpenFoxDesktopSection'

export function UpdatesTab() {
  const t = useT()
  const showChangelogSetting = useSetting(SETTINGS_KEYS.DISPLAY_SHOW_CHANGELOG_ON_UPDATE, 'true').value
  const updateChannelSetting = useSetting(SETTINGS_KEYS.UPDATE_CHANNEL, 'stable').value
  const updateRegistrySetting = useSetting(SETTINGS_KEYS.UPDATE_REGISTRY, 'npm').value
  const updateRegistry = updateRegistrySetting === 'github' ? 'github' : 'npm'
  const updateCheckIntervalSetting = useSetting(SETTINGS_KEYS.UPDATE_CHECK_INTERVAL, '1h').value

  const [updateChannel, setUpdateChannel] = useState(updateChannelSetting || 'stable')
  const [pendingChannel, setPendingChannel] = useState<string | null>(null)
  const [showUpdateModal, setShowUpdateModal] = useState(false)
  const [showChangelogModal, setShowChangelogModal] = useState(false)
  const version = useConfig().config?.version ?? null
  const updateStatus = useUpdateStore((state) => state.status)
  const latestVersion = useUpdateStore((state) => state.latest)
  const checkForUpdate = useUpdateStore((state) => state.check)
  const versionInfo = version && latestVersion ? { current: version, latest: latestVersion } : null
  // "Up to date" only answers a manual check; the background check on app
  // load may be hours old by the time this tab is opened.
  const [manuallyChecked, setManuallyChecked] = useState(false)

  useEffect(() => {
    if (updateChannelSetting) {
      setUpdateChannel(updateChannelSetting)
    }
  }, [updateChannelSetting])

  const handleChannelSelect = (newChannel: string) => {
    if (newChannel === updateChannel) return
    setPendingChannel(newChannel)
  }

  const handleConfirmChannelChange = () => {
    if (!pendingChannel) return
    const channelToApply = pendingChannel
    setPendingChannel(null)
    setUpdateChannel(channelToApply)
    void setSetting(SETTINGS_KEYS.UPDATE_CHANNEL, channelToApply)
    void checkForUpdate(true, channelToApply, updateRegistry)
  }

  const handleRegistryChange = (nextRegistry: string) => {
    const normalized = nextRegistry === 'github' ? 'github' : 'npm'
    void setSetting(SETTINGS_KEYS.UPDATE_REGISTRY, normalized)
    setManuallyChecked(true)
    void checkForUpdate(true, updateChannel, normalized)
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-medium text-text-primary mb-1">
          {updateStatus === 'available' && (
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-accent-primary mr-1.5 align-middle" />
          )}
          {t({ en: 'Updates', fr: 'Mises à jour' })}
        </h3>
        <p className="text-sm text-text-muted mb-4">
          {version ? (
            <>
              {t({ en: 'Current version:', fr: 'Version actuelle :' })}{' '}
              <span className="font-mono">{`v${version}`}</span>
            </>
          ) : (
            t({
              en: 'Check for a new OpenFox version.',
              fr: 'Vérifiez si une nouvelle version d’OpenFox est disponible.',
            })
          )}
        </p>
        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            onClick={() => {
              setManuallyChecked(true)
              void checkForUpdate(true, updateChannel, updateRegistry)
            }}
            disabled={updateStatus === 'checking'}
          >
            {updateStatus === 'checking'
              ? t({ en: 'Checking…', fr: 'Vérification…' })
              : t({ en: 'Check for Updates', fr: 'Vérifier les mises à jour' })}
          </Button>
          {manuallyChecked && updateStatus === 'upToDate' && (
            <span className="text-sm text-text-muted">{t({ en: 'Up to date', fr: 'À jour' })}</span>
          )}
          {updateStatus === 'error' && (
            <span className="text-sm text-text-muted">
              {t({ en: 'Update check failed', fr: 'Échec de la vérification des mises à jour' })}
            </span>
          )}
          {updateStatus === 'available' && (
            <button onClick={() => setShowUpdateModal(true)} className="text-sm text-accent-primary hover:underline">
              {t(
                { en: 'Update to v{{version}} →', fr: 'Mettre à jour vers la v{{version}} →' },
                { version: latestVersion ?? '' },
              )}
            </button>
          )}
        </div>

        <UpdateChannelSection
          channel={updateChannel}
          pendingChannel={pendingChannel}
          onSelect={handleChannelSelect}
          onConfirm={handleConfirmChannelChange}
          onCancel={() => setPendingChannel(null)}
        />

        <div className="mt-4">
          <label htmlFor="openfox-update-registry" className="block text-sm font-medium text-text-primary mb-1">
            {t({ en: 'Update Registry', fr: 'Registre de mise à jour' })}
          </label>
          <p className="text-sm text-text-muted mb-3">
            {t({
              en: 'Choose where OpenFox checks and fetches updates from.',
              fr: 'Choisissez d’où OpenFox récupère les mises à jour.',
            })}
          </p>
          <select
            id="openfox-update-registry"
            value={updateRegistry}
            onChange={(e) => handleRegistryChange(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-bg-primary border border-border rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary"
          >
            <option value="npm">
              {t({
                en: 'npm registry (default, published releases)',
                fr: 'Registre npm (par défaut, versions publiées)',
              })}
            </option>
            <option value="github">
              {t({
                en: 'GitHub (install straight from pushed tags, no npm wait)',
                fr: 'GitHub (directement depuis les tags, sans attendre npm)',
              })}
            </option>
          </select>
          {updateRegistry === 'github' && (
            <div className="mt-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
              {t({
                en: 'Installs directly from the latest pushed GitHub tag (clones and builds locally when installed globally via npm), skipping npm propagation delay.',
                fr: 'Installe directement depuis le dernier tag GitHub poussé (clone et compile localement si installé via npm global), sans attendre la validation npm.',
              })}
            </div>
          )}
        </div>

        <div className="mt-4">
          <label htmlFor="openfox-update-check-interval" className="block text-sm font-medium text-text-primary mb-1">
            {t({ en: 'Check for OpenFox updates', fr: 'Vérification des mises à jour OpenFox' })}
          </label>
          <p className="text-sm text-text-muted mb-3">
            {t({
              en: 'How often OpenFox checks for a new version after startup and notifies you when one is available.',
              fr: 'Fréquence à laquelle OpenFox vérifie une nouvelle version après le démarrage et vous notifie quand elle est disponible.',
            })}
          </p>
          <select
            id="openfox-update-check-interval"
            value={updateCheckIntervalSetting || '1h'}
            onChange={(e) => void setSetting(SETTINGS_KEYS.UPDATE_CHECK_INTERVAL, e.target.value)}
            className="w-full px-3 py-2 text-sm bg-bg-primary border border-border rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary"
          >
            <option value="5m">{t({ en: 'Every 5 minutes', fr: 'Toutes les 5 minutes' })}</option>
            <option value="30m">{t({ en: 'Every 30 minutes', fr: 'Toutes les 30 minutes' })}</option>
            <option value="1h">{t({ en: 'Every hour', fr: 'Toutes les heures' })}</option>
            <option value="3h">{t({ en: 'Every 3 hours', fr: 'Toutes les 3 heures' })}</option>
            <option value="6h">{t({ en: 'Every 6 hours', fr: 'Toutes les 6 heures' })}</option>
            <option value="12h">{t({ en: 'Every 12 hours', fr: 'Toutes les 12 heures' })}</option>
            <option value="24h">{t({ en: 'Every 24 hours', fr: 'Toutes les 24 heures' })}</option>
          </select>
        </div>
      </div>

      <AutoUpdateModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        versionInfo={versionInfo}
        channel={updateChannel}
        registry={updateRegistry}
      />

      <div className="flex items-center justify-between pt-2">
        <button onClick={() => setShowChangelogModal(true)} className="text-sm text-accent-primary hover:underline">
          {t({ en: 'View Changelog →', fr: 'Voir le journal →' })}
        </button>
        <label className="flex items-center gap-2 cursor-pointer">
          <span className="text-xs text-text-muted">
            {t({ en: 'Show on update', fr: 'Afficher lors des mises à jour' })}
          </span>
          <Toggle
            enabled={showChangelogSetting === 'true'}
            onClick={() => {
              const newValue = showChangelogSetting === 'true' ? 'false' : 'true'
              void setSetting(SETTINGS_KEYS.DISPLAY_SHOW_CHANGELOG_ON_UPDATE, newValue)
            }}
          />
        </label>
      </div>
      <ChangelogModal isOpen={showChangelogModal} onClose={() => setShowChangelogModal(false)} />

      <hr className="border-border" />
      <OpenFoxDesktopSection />

      <hr className="border-border" />
      <BackupsSection channel={updateChannel} />
    </div>
  )
}
