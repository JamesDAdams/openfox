import { useEffect, useState } from 'react'
import { authFetch } from '../../lib/api'
import { Button } from '../shared/Button'
import { DirectoryBrowser } from '../shared/DirectoryBrowser'
import { FolderIcon } from '../shared/icons'
import { SettingsSaveRow } from '../shared/SettingsSaveRow'
import { useT } from '../../hooks/useT'

export interface WhitelistSettings {
  paths: string
  rejectionMessage: string
}

const FIELD_CLASS =
  'w-full px-2 py-1.5 bg-bg-tertiary border border-border rounded text-sm font-mono resize-none focus:outline-none focus:ring-1 focus:ring-accent-primary'

export async function fetchWhitelistSettings(projectId?: string): Promise<WhitelistSettings> {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''
  const res = await authFetch(`/api/whitelist${query}`)
  if (!res.ok) throw new Error(`Failed to load whitelist settings (${res.status})`)
  return (await res.json()) as WhitelistSettings
}

export async function saveWhitelistSettings(
  projectId: string | undefined,
  values: WhitelistSettings,
): Promise<boolean> {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''
  const res = await authFetch(`/api/whitelist${query}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(values),
  })
  return res.ok
}

/**
 * Whitelist editor for the built-in `whitelist` / `whitelist_only` danger
 * levels: the external paths agents may reach without confirmation, and the
 * message returned to the AI when `whitelist_only` rejects a path.
 */
export function WhitelistSettingsForm({ projectId, dangerLevel }: { projectId?: string; dangerLevel: string }) {
  const t = useT()
  const [values, setValues] = useState<WhitelistSettings>({ paths: '', rejectionMessage: '' })
  const [loaded, setLoaded] = useState(false)
  const [saved, setSaved] = useState(false)
  const [browsing, setBrowsing] = useState(false)

  useEffect(() => {
    let cancelled = false
    void fetchWhitelistSettings(projectId)
      .then((data) => {
        if (cancelled) return
        setValues(data)
        setLoaded(true)
      })
      .catch(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [projectId])

  const save = async () => {
    const ok = await saveWhitelistSettings(projectId, values)
    if (!ok) return
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  if (!loaded) {
    return <p className="text-xs text-text-muted">{t({ en: 'Loading…', fr: 'Chargement…' })}</p>
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="flex items-center justify-between mb-1 gap-2">
          <label className="block text-xs text-text-secondary" htmlFor="whitelist-paths">
            {t({
              en: 'Whitelisted paths (outside project, one per line)',
              fr: 'Chemins en liste blanche (hors projet, un par ligne)',
            })}
          </label>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setBrowsing(true)}
            className="text-xs py-0.5 px-2 h-6 flex items-center shrink-0"
          >
            <FolderIcon className="w-3.5 h-3.5 mr-1 text-text-muted" />
            {t({ en: 'Browse folder…', fr: 'Parcourir…' })}
          </Button>
        </div>
        <textarea
          id="whitelist-paths"
          value={values.paths}
          onChange={(e) => setValues((state) => ({ ...state, paths: e.target.value }))}
          rows={4}
          className={FIELD_CLASS}
          placeholder={t({
            en: '/Users/you/Library/Application Support/openfox-dev',
            fr: '/Users/vous/Library/Application Support/openfox-dev',
          })}
        />
        <p className="mt-1 text-xs text-text-muted">
          {t({
            en: 'Absolute or home-relative paths (~/…) outside the project that agents can access without confirmation.',
            fr: 'Chemins absolus ou relatifs au dossier utilisateur (~/…) hors projet auxquels les agents peuvent accéder sans confirmation.',
          })}
        </p>
      </div>

      {dangerLevel === 'whitelist_only' ? (
        <div>
          <label className="block text-xs text-text-secondary mb-1" htmlFor="whitelist-rejection-message">
            {t({ en: 'Rejection message to AI', fr: 'Message de refus envoyé à l’IA' })}
          </label>
          <textarea
            id="whitelist-rejection-message"
            value={values.rejectionMessage}
            onChange={(e) => setValues((state) => ({ ...state, rejectionMessage: e.target.value }))}
            rows={3}
            className={FIELD_CLASS}
          />
          <p className="mt-1 text-xs text-text-muted">
            {t({
              en: 'Message returned to the AI in "Whitelist Only" mode when it tries to access a path outside the project that is not in the whitelist.',
              fr: 'Message renvoyé à l’IA en mode « Liste blanche uniquement » lorsqu’elle tente d’accéder à un chemin hors projet non autorisé.',
            })}
          </p>
        </div>
      ) : null}

      <SettingsSaveRow saved={saved} onSave={() => void save()} />

      {browsing ? (
        <DirectoryBrowser
          onSelect={(selectedPath) => {
            setValues((state) => {
              const lines = state.paths
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean)
              if (!lines.includes(selectedPath)) lines.push(selectedPath)
              return { ...state, paths: lines.join('\n') }
            })
            setBrowsing(false)
          }}
          onClose={() => setBrowsing(false)}
        />
      ) : null}
    </div>
  )
}
