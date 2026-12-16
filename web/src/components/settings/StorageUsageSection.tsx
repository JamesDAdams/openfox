import { useState } from 'react'
import { useT } from '../../hooks/useT'
import { Button } from '../shared/Button'
import { ConfirmModal } from '../shared/ConfirmModal'
import { useStorageUsage } from '../../hooks/useStorageUsage'
import { pruneOldSessionsByAge } from '../../lib/resources'
import { formatStorageSize } from '../../lib/format-storage'
import { useSessionStore } from '../../stores/session'
import type { StorageEntryKey } from '@shared/storage.js'

const PRUNE_PRESETS = [30, 90, 365] as const

const BREAKDOWN_TRANSLATIONS: Record<StorageEntryKey, { en: string; fr: string }> = {
  conversations: { en: 'Conversations', fr: 'Conversations' },
  database: { en: 'Database (other data)', fr: 'Base de données (autres données)' },
  backups: { en: 'Backups', fr: 'Sauvegardes' },
  workspaces: { en: 'Workspaces', fr: 'Espaces de travail' },
  plugins: { en: 'Plugins', fr: 'Plugins' },
  config: { en: 'Configuration', fr: 'Configuration' },
  agents: { en: 'Agents', fr: 'Agents' },
  skills: { en: 'Skills', fr: 'Compétences' },
  commands: { en: 'Commands', fr: 'Commandes' },
  workflows: { en: 'Workflows', fr: 'Workflows' },
  marketplace: { en: 'Marketplace', fr: 'Marketplace' },
  other: { en: 'Other', fr: 'Autre' },
}

export function StorageUsageSection() {
  const t = useT()
  const { usage, loading, error } = useStorageUsage()
  const callerSessionId = useSessionStore((state) => state.focusedSessionId ?? state.currentSession?.id ?? null)

  const [pruneDays, setPruneDays] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [pluginsExpanded, setPluginsExpanded] = useState(false)

  const flash = (message: string) => {
    setStatus(message)
    setTimeout(() => setStatus(null), 5000)
  }

  const handleConfirmPrune = async () => {
    if (pruneDays === null || busy) return
    const days = pruneDays
    setPruneDays(null)
    setBusy(true)
    try {
      const result = await pruneOldSessionsByAge(days, callerSessionId)
      flash(
        t(
          {
            en: 'Deleted {{count}} conversations ({{kept}} kept), reclaimed {{freed}}.',
            fr: '{{count}} conversations supprimées ({{kept}} conservées), {{freed}} récupérés.',
          },
          {
            count: result.deleted,
            kept: result.keptSessionIds?.length ?? 0,
            freed: formatStorageSize(result.freedBytes),
          },
        ),
      )
    } catch {
      flash(t({ en: 'Failed to free up space', fr: 'Échec de la libération de l’espace' }))
    } finally {
      setBusy(false)
    }
  }

  const entries = usage ? [...usage.breakdown].filter((entry) => entry.bytes > 0).sort((a, b) => b.bytes - a.bytes) : []

  return (
    <div>
      <h3 className="text-sm font-medium text-text-primary mb-1">{t({ en: 'Storage', fr: 'Stockage' })}</h3>
      <p className="text-sm text-text-muted mb-3">
        {t({
          en: 'Space used by OpenFox on this machine, broken down by category.',
          fr: 'Espace utilisé par OpenFox sur cette machine, détaillé par catégorie.',
        })}
      </p>

      {status && (
        <div className="mb-3 px-3 py-1.5 rounded bg-bg-secondary border border-border text-xs text-accent-primary">
          {status}
        </div>
      )}

      {error ? (
        <div className="text-xs text-accent-error py-2">
          {t({ en: 'Failed to load storage usage.', fr: 'Échec du chargement de l’espace occupé.' })}
        </div>
      ) : loading || !usage ? (
        <div className="text-xs text-text-muted py-2">{t({ en: 'Measuring storage…', fr: 'Mesure du stockage…' })}</div>
      ) : (
        <>
          <div className="mb-2 flex items-baseline gap-2">
            <span className="text-lg font-semibold text-text-primary">{formatStorageSize(usage.totalBytes)}</span>
            <span className="text-xs text-text-muted truncate" title={usage.rootDir}>
              {usage.rootDir}
            </span>
          </div>

          <div className="space-y-1 mb-3">
            {entries.map((entry) => (
              <div key={entry.key}>
                <div className="flex items-center justify-between px-2 py-1 rounded bg-bg-secondary border border-border text-xs">
                  <span className="text-text-primary">
                    {t(BREAKDOWN_TRANSLATIONS[entry.key])}
                    {entry.key === 'conversations' && (
                      <span className="text-text-muted">
                        {t({ en: ' ({{count}})', fr: ' ({{count}})' }, { count: usage.conversations.count })}
                      </span>
                    )}
                    {entry.key === 'plugins' && usage.plugins.length > 0 && (
                      <span className="text-text-muted">
                        {t({ en: ' ({{count}})', fr: ' ({{count}})' }, { count: usage.plugins.length })}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-2">
                    {entry.key === 'plugins' && usage.plugins.length > 0 && (
                      <button
                        type="button"
                        className="text-text-muted hover:text-text-primary"
                        aria-expanded={pluginsExpanded}
                        onClick={() => setPluginsExpanded((expanded) => !expanded)}
                      >
                        {pluginsExpanded
                          ? t({ en: 'Hide details', fr: 'Masquer le détail' })
                          : t({ en: 'Show details', fr: 'Voir le détail' })}
                      </button>
                    )}
                    <span className="text-text-muted">{formatStorageSize(entry.bytes)}</span>
                  </span>
                </div>
                {entry.key === 'plugins' && pluginsExpanded && (
                  <div className="mt-1 ml-4 space-y-1">
                    {usage.plugins.map((plugin) => (
                      <div
                        key={plugin.name}
                        className="flex items-center justify-between px-2 py-1 rounded bg-bg-secondary border border-border text-xs"
                      >
                        <span className="text-text-primary font-mono">{plugin.name}</span>
                        <span className="text-text-muted">{formatStorageSize(plugin.bytes)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-muted">
              {t({
                en: 'Free up space by deleting conversations older than:',
                fr: 'Libérer de l’espace en supprimant les conversations plus anciennes que :',
              })}
            </span>
            {PRUNE_PRESETS.map((days) => (
              <Button key={days} variant="secondary" size="sm" disabled={busy} onClick={() => setPruneDays(days)}>
                {t({ en: '{{days}} days', fr: '{{days}} jours' }, { days })}
              </Button>
            ))}
          </div>
        </>
      )}

      <ConfirmModal
        isOpen={pruneDays !== null}
        onClose={() => setPruneDays(null)}
        onConfirm={handleConfirmPrune}
        title={t({ en: 'Delete Old Conversations', fr: 'Supprimer les anciennes conversations' })}
        confirmLabel={t({ en: 'Delete', fr: 'Supprimer' })}
        confirmVariant="danger"
        message={t(
          {
            en: 'Permanently delete every conversation older than {{days}} days? A backup is taken first, and the current session plus running ones are kept.',
            fr: 'Supprimer définitivement toutes les conversations de plus de {{days}} jours ? Une sauvegarde est créée avant, et la session en cours ainsi que celles en exécution sont conservées.',
          },
          { days: pruneDays ?? 0 },
        )}
      />
    </div>
  )
}
