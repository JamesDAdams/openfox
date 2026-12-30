import { useState } from 'react'
import type { ApmConflict, ApmDependencyItem, ApmItemKind, ApmScope } from '@shared/apm.js'
import { apmItemKey } from '@shared/apm.js'
import { useT } from '../../hooks/useT'
import { useResource } from '../../hooks/useResource'
import {
  apmStatusResource,
  checkApmUpdates,
  installApmRepo,
  setApmAutoUpdateEnabled,
  setApmConflictResolution,
  setApmItemDisabled,
  uninstallApmRepo,
  updateApmRepos,
} from '../../lib/resources'
import { Button } from '../shared/Button'
import { Input } from '../shared/Input'
import { Toggle } from '../shared/Toggle'

interface ApmSectionProps {
  scope: ApmScope
  workdir?: string | undefined
}

export function ApmSection({ scope, workdir }: ApmSectionProps) {
  const t = useT()
  const { data: status, loading, error, refresh } = useResource(apmStatusResource, scope, workdir)
  const [repoInput, setRepoInput] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionInfo, setActionInfo] = useState<string | null>(null)

  const runAction = async (key: string, action: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key)
    setActionError(null)
    setActionInfo(null)
    try {
      const result = await action()
      if (!result.ok && result.error) setActionError(result.error)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const handleInstall = async () => {
    const ref = repoInput.trim()
    if (!ref) return
    await runAction('install', async () => {
      const result = await installApmRepo(scope, ref, workdir)
      if (result.ok) setRepoInput('')
      return result
    })
  }

  const handleCheck = async () => {
    await runAction('check', () => checkApmUpdates(scope, workdir))
  }

  const handleUpdateAll = async () => {
    await runAction('update-all', () => updateApmRepos(scope, workdir))
  }

  const handleUpdateOne = async (dep: ApmDependencyItem) => {
    await runAction(`update:${dep.ref}`, async () => {
      const result = await updateApmRepos(scope, workdir, dep.ref)
      if (result.ok) {
        setActionInfo(t({ en: 'Updated {{ref}}', fr: '{{ref}} mis à jour' }, { ref: dep.name ?? dep.repoUrl }))
      }
      return result
    })
  }

  const handleRemove = async (dep: ApmDependencyItem) => {
    await runAction(`remove:${dep.ref}`, async () => {
      const result = await uninstallApmRepo(scope, dep.ref, workdir)
      if (result.ok) {
        setActionInfo(t({ en: 'Removed {{ref}}', fr: '{{ref}} supprimé' }, { ref: dep.name ?? dep.repoUrl }))
      }
      return result
    })
  }

  const handleAutoUpdateToggle = async () => {
    const next = !(status?.autoUpdate ?? false)
    await runAction('auto-update', () => setApmAutoUpdateEnabled(scope, next, workdir))
  }

  const handleItemToggle = async (kind: ApmItemKind, id: string, disabled: boolean) => {
    await runAction(`item:${kind}:${id}`, () => setApmItemDisabled(scope, kind, id, disabled, workdir))
  }

  const handleConflictChoice = async (conflict: ApmConflict, resolution: 'apm' | 'existing') => {
    if (conflict.resolution === resolution) return
    await runAction(`conflict:${conflict.kind}:${conflict.normalizedId}`, () =>
      setApmConflictResolution(scope, conflict.kind, conflict.apmId, resolution, workdir),
    )
  }

  function ItemToggles({ dep }: { dep: ApmDependencyItem }) {
    const disabled = new Set(dep.disabled ?? [])
    const groups: Array<{ kind: ApmItemKind; label: string; ids: string[] }> = [
      { kind: 'skill' as const, label: t({ en: 'Skills', fr: 'Compétences' }), ids: dep.skills },
      { kind: 'agent' as const, label: t({ en: 'Agents', fr: 'Agents' }), ids: dep.agents },
      { kind: 'workflow' as const, label: t({ en: 'Workflows', fr: 'Workflows' }), ids: dep.workflows ?? [] },
      { kind: 'command' as const, label: t({ en: 'Commands', fr: 'Commandes' }), ids: dep.commands ?? [] },
      { kind: 'script' as const, label: t({ en: 'Scripts', fr: 'Scripts' }), ids: dep.scripts ?? [] },
      { kind: 'mcp' as const, label: t({ en: 'MCP servers', fr: 'Serveurs MCP' }), ids: dep.mcpServers },
    ].filter((group) => group.ids.length > 0)
    if (groups.length === 0) return null
    return (
      <div className="mt-3 pt-3 border-t border-border flex flex-col gap-2">
        {groups.map((group) => (
          <div key={group.kind}>
            <div className="text-xs font-medium text-text-secondary mb-1">{group.label}</div>
            <div className="flex flex-col gap-1">
              {group.ids.map((id) => {
                const isDisabled = disabled.has(apmItemKey(group.kind, id))
                return (
                  <div key={id} className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs break-all ${
                        isDisabled ? 'text-text-muted line-through' : 'text-text-primary'
                      }`}
                    >
                      {id}
                    </span>
                    <Toggle
                      enabled={!isDisabled}
                      disabled={busy !== null}
                      label={t({ en: 'Enable {{id}}', fr: 'Activer {{id}}' }, { id })}
                      onClick={() => void handleItemToggle(group.kind, id, !isDisabled)}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    )
  }

  function ConflictList({ conflicts }: { conflicts: ApmConflict[] }) {
    return (
      <div className="mt-3 pt-3 border-t border-border flex flex-col gap-2">
        <div className="text-xs font-medium text-text-secondary">
          {t({ en: 'ID conflicts', fr: 'Conflits d’identifiants' })}
        </div>
        {conflicts.map((conflict) => (
          <div
            key={`${conflict.kind}:${conflict.normalizedId}`}
            className="flex items-center justify-between gap-2 flex-wrap"
          >
            <div className="min-w-0 flex-1">
              <span className="text-xs font-medium text-text-primary break-all">{conflict.apmId}</span>
              <span className="text-xs text-text-muted ml-2">{conflict.kind}</span>
              <div className="text-xs text-text-muted break-all">
                {t({ en: 'existing: {{id}}', fr: 'existant : {{id}}' }, { id: conflict.existingId })}
                {conflict.existingSource ? ` (${conflict.existingSource})` : ''}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button
                variant={conflict.resolution === 'apm' ? 'primary' : 'secondary'}
                size="sm"
                disabled={busy !== null}
                onClick={() => void handleConflictChoice(conflict, 'apm')}
              >
                {t({ en: 'Keep APM', fr: 'Garder APM' })}
              </Button>
              <Button
                variant={conflict.resolution === 'existing' ? 'primary' : 'secondary'}
                size="sm"
                disabled={busy !== null}
                onClick={() => void handleConflictChoice(conflict, 'existing')}
              >
                {t({ en: 'Keep existing', fr: 'Garder l’existant' })}
              </Button>
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (loading && !status) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-muted">{t({ en: 'Loading APM status…', fr: 'Chargement du statut APM…' })}</p>
      </div>
    )
  }

  if (error && !status) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-accent-error">{String(error)}</p>
        <div>
          <Button variant="secondary" size="sm" onClick={() => void refresh()}>
            {t({ en: 'Retry', fr: 'Réessayer' })}
          </Button>
        </div>
      </div>
    )
  }

  const cliAvailable = status?.available ?? false
  const dependencies = status?.dependencies ?? []
  const outdatedCount = status?.outdatedCount ?? 0
  const autoUpdate = status?.autoUpdate ?? false

  return (
    <div className="flex flex-col gap-6">
      <section>
        <h2 className="text-sm font-medium text-text-primary mb-1">
          {t({ en: 'APM repositories', fr: 'Dépôts APM' })}
        </h2>
        <p className="text-sm text-text-muted mb-3">
          {t({
            en: 'Install skills, agents and MCP servers from git repositories with the APM CLI. OpenFox loads them automatically and keeps them up to date.',
            fr: 'Installez des compétences, agents et serveurs MCP depuis des dépôts git avec la CLI APM. OpenFox les charge automatiquement et les maintient à jour.',
          })}
        </p>

        {!cliAvailable ? (
          <div className="rounded border border-accent-error/40 bg-accent-error/5 p-3 text-xs text-accent-error">
            {t({
              en: 'The APM CLI ("apm") was not found. Install it from https://github.com/microsoft/apm (for example: brew install apm).',
              fr: 'La CLI APM (« apm ») est introuvable. Installez-la depuis https://github.com/microsoft/apm (par exemple : brew install apm).',
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2 mb-2 text-xs text-text-muted">
            <span>
              {t(
                { en: 'CLI version: {{version}}', fr: 'Version de la CLI : {{version}}' },
                { version: status?.cliVersion ?? 'unknown' },
              )}
            </span>
            <span>{t({ en: 'Check interval: hourly', fr: 'Vérification : toutes les heures' })}</span>
          </div>
        )}

        <div className="flex items-center justify-between py-2">
          <div className="flex-1 min-w-0 mr-3">
            <div className="text-sm text-text-primary">
              {t({ en: 'Auto-update (checked hourly)', fr: 'Mise à jour automatique (vérifiée toutes les heures)' })}
            </div>
            <div className="text-xs text-text-muted">
              {t({
                en: 'Automatically runs "apm update" once per hour when new versions are found.',
                fr: 'Exécute automatiquement « apm update » une fois par heure lorsque de nouvelles versions sont disponibles.',
              })}
            </div>
          </div>
          <Toggle enabled={autoUpdate} onClick={() => void handleAutoUpdateToggle()} />
        </div>

        <div className="flex items-center gap-2 mt-3">
          <Input
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder={t({
              en: 'Git repo URL or owner/repo (e.g. owner/repo#v1.0.0)',
              fr: 'URL de dépôt git ou owner/repo (ex. owner/repo#v1.0.0)',
            })}
            className="flex-1"
            disabled={busy !== null || !cliAvailable}
          />
          <Button
            variant="primary"
            size="md"
            disabled={busy !== null || !repoInput.trim() || !cliAvailable}
            onClick={() => void handleInstall()}
          >
            {busy === 'install'
              ? t({ en: 'Installing…', fr: 'Installation…' })
              : t({ en: 'Add repository', fr: 'Ajouter le dépôt' })}
          </Button>
        </div>
      </section>

      {actionError ? <p className="text-xs text-accent-error break-words">{actionError}</p> : null}
      {actionInfo ? <p className="text-xs text-accent-primary">{actionInfo}</p> : null}

      <section>
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <h3 className="text-sm font-medium text-text-primary">
            {t({ en: 'Installed packages', fr: 'Paquets installés' })}
          </h3>
          <div className="flex items-center gap-2">
            {outdatedCount > 0 ? (
              <span className="text-xs text-accent-primary">
                {t(
                  { en: '{{count}} update(s) available', fr: '{{count}} mise(s) à jour disponible(s)' },
                  { count: outdatedCount },
                )}
              </span>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              disabled={busy !== null || !cliAvailable || dependencies.length === 0}
              onClick={() => void handleCheck()}
            >
              {busy === 'check'
                ? t({ en: 'Checking…', fr: 'Vérification…' })
                : t({ en: 'Check for updates', fr: 'Vérifier les mises à jour' })}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={busy !== null || !cliAvailable || outdatedCount === 0}
              onClick={() => void handleUpdateAll()}
            >
              {busy === 'update-all'
                ? t({ en: 'Updating…', fr: 'Mise à jour…' })
                : t({ en: 'Update all', fr: 'Tout mettre à jour' })}
            </Button>
          </div>
        </div>

        {dependencies.length === 0 ? (
          <p className="text-sm text-text-muted">
            {t({ en: 'No APM repositories configured.', fr: 'Aucun dépôt APM configuré.' })}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {dependencies.map((dep) => {
              const title = dep.name ?? dep.repoUrl
              const versionText = dep.version ?? dep.resolvedRef
              return (
                <div key={dep.ref} className="rounded border border-border bg-bg-tertiary p-3">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-text-primary break-all">{title}</span>
                        {versionText ? <span className="text-xs text-text-muted">{versionText}</span> : null}
                        {dep.updateAvailable ? (
                          <span className="text-xs text-accent-primary">
                            {t({ en: 'Update available', fr: 'Mise à jour disponible' })}
                            {dep.latestRef ? ` → ${dep.latestRef}` : ''}
                          </span>
                        ) : null}
                        {dep.status ? (
                          <span className="text-xs text-text-muted">
                            {dep.status === 'up-to-date'
                              ? t({ en: 'Up to date', fr: 'À jour' })
                              : dep.status === 'outdated'
                                ? t({ en: 'Outdated', fr: 'Obsolète' })
                                : t({ en: 'Unknown', fr: 'Inconnu' })}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs text-text-muted mt-1 break-all">{dep.repoUrl}</div>
                      <div className="flex items-center gap-3 mt-2 text-xs text-text-muted flex-wrap">
                        <span>
                          {t({ en: '{{count}} skill(s)', fr: '{{count}} compétence(s)' }, { count: dep.skills.length })}
                        </span>
                        <span>
                          {t({ en: '{{count}} agent(s)', fr: '{{count}} agent(s)' }, { count: dep.agents.length })}
                        </span>
                        {(dep.commands ?? []).length > 0 ? (
                          <span>
                            {t(
                              { en: '{{count}} command(s)', fr: '{{count}} commande(s)' },
                              { count: (dep.commands ?? []).length },
                            )}
                          </span>
                        ) : null}
                        {(dep.scripts ?? []).length > 0 ? (
                          <span>
                            {t(
                              { en: '{{count}} script(s)', fr: '{{count}} script(s)' },
                              { count: (dep.scripts ?? []).length },
                            )}
                          </span>
                        ) : null}
                        <span>
                          {t(
                            { en: '{{count}} MCP server(s)', fr: '{{count}} serveur(s) MCP' },
                            {
                              count: dep.mcpServers.length,
                            },
                          )}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy !== null || !cliAvailable}
                        onClick={() => void handleUpdateOne(dep)}
                      >
                        {busy === `update:${dep.ref}`
                          ? t({ en: 'Updating…', fr: 'Mise à jour…' })
                          : t({ en: 'Update', fr: 'Mettre à jour' })}
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busy !== null || !cliAvailable}
                        onClick={() => void handleRemove(dep)}
                      >
                        {busy === `remove:${dep.ref}`
                          ? t({ en: 'Removing…', fr: 'Suppression…' })
                          : t({ en: 'Remove', fr: 'Supprimer' })}
                      </Button>
                    </div>
                  </div>
                  <ItemToggles dep={dep} />
                  {dep.conflicts && dep.conflicts.length > 0 ? <ConflictList conflicts={dep.conflicts} /> : null}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {status?.lastCheckedAt ? (
        <p className="text-xs text-text-muted">
          {t(
            { en: 'Last checked: {{date}}', fr: 'Dernière vérification : {{date}}' },
            { date: new Date(status.lastCheckedAt).toLocaleString() },
          )}
        </p>
      ) : null}
    </div>
  )
}
