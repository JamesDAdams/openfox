import { useState } from 'react'
import { Modal } from '../shared/SelfContainedModal'
import { authFetch } from '../../lib/api'
import { setApmMcpConfig, type McpServerInfo } from '../../lib/resources'
import { useT } from '../../hooks/useT'
import { ErrorBanner } from './CRUDModal'
import {
  McpServerFormFields,
  McpFormActions,
  DEFAULT_MCP_FORM_DATA,
  buildMcpTransportBody,
  recordToKeyValues,
  settingsToKeyValues,
  type McpFormData,
} from './tabs/ToolsTab'

/** Form state for one MCP server, seeded from its live config. */
export function mcpFormFromServer(server: McpServerInfo): McpFormData {
  return {
    name: server.name,
    transport: (server.config.transport as 'stdio' | 'http') ?? 'stdio',
    command: server.config.command ?? '',
    args: server.config.args?.join(' ') ?? '',
    env: recordToKeyValues(server.config.env),
    url: server.config.url ?? '',
    headers: recordToKeyValues(server.config.headers),
    oauth: server.config.oauth ?? false,
    oauthClientName: server.config.oauthClientName ?? '',
    timeout: server.config.timeout !== undefined ? String(server.config.timeout) : '',
    icon: server.config.icon ?? '',
    description: server.config.description ?? '',
    settings: settingsToKeyValues(server.config.settings),
  }
}

export interface McpServerEditModalProps {
  /** Server being edited, or null to add a new one. */
  server: McpServerInfo | null
  /** Project scope for an added server (undefined = global config). Ignored when editing: the server's own scope wins. */
  workdir?: string
  onClose: () => void
  onSaved: () => void | Promise<void>
}

/**
 * Add / edit one MCP server, shared by Settings → Tools, Project Settings → MCP Servers and
 * Customizations → MCP Servers. An APM-provided server keeps its structure (command, url, env keys…)
 * from the APM package: only the values can change, stored as an APM override.
 */
export function McpServerEditModal({ server, workdir, onClose, onSaved }: McpServerEditModalProps) {
  const t = useT()
  const adding = server === null
  const apm = server?.source === 'apm'
  const projectWorkdir = adding ? workdir : server.projectWorkdir
  const [form, setForm] = useState<McpFormData>(() => (server ? mcpFormFromServer(server) : DEFAULT_MCP_FORM_DATA))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const validate = (): string | null => {
    if (adding && !form.name.trim()) return t({ en: 'Name is required', fr: 'Le nom est requis' })
    if (form.transport === 'stdio' && !form.command.trim()) {
      return t({ en: 'Command is required for stdio transport', fr: 'La commande est requise pour le transport stdio' })
    }
    if (form.transport === 'http' && !form.url.trim()) {
      return t({ en: 'URL is required for HTTP transport', fr: 'L’URL est requise pour le transport HTTP' })
    }
    return null
  }

  const save = async () => {
    const validationError = validate()
    if (validationError) {
      setError(validationError)
      return
    }
    setSaving(true)
    setError(null)
    try {
      if (apm && server) {
        const result = await setApmMcpConfig(
          server.projectWorkdir ? 'project' : 'global',
          server.name,
          buildMcpTransportBody(form, false),
          server.projectWorkdir,
        )
        if (!result.ok)
          throw new Error(
            result.error ?? t({ en: 'Failed to save server', fr: 'Échec de l’enregistrement du serveur' }),
          )
      } else {
        const body = {
          ...buildMcpTransportBody(form, adding),
          ...(projectWorkdir ? { workdir: projectWorkdir } : {}),
        }
        const res = await authFetch(
          adding ? '/api/mcp/servers' : `/api/mcp/servers/${encodeURIComponent(server!.name)}`,
          {
            method: adding ? 'POST' : 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          },
        )
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        if (!res.ok)
          throw new Error(data.error ?? t({ en: 'Failed to save server', fr: 'Échec de l’enregistrement du serveur' }))
      }
      await onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const title = apm
    ? t({ en: 'Edit MCP Server: {{name}}', fr: 'Modifier le serveur MCP : {{name}}' }, { name: server!.name })
    : adding
      ? t({ en: 'Add MCP Server', fr: 'Ajouter un serveur MCP' })
      : t({ en: 'Edit MCP Server: {{name}}', fr: 'Modifier le serveur MCP : {{name}}' }, { name: server!.name })

  return (
    <Modal isOpen onClose={onClose} title={title} size="sm">
      <div className="space-y-3">
        {apm ? (
          <p className="text-xs text-text-muted">
            {t({
              en: 'This server comes from an APM package. Only the environment variable values can be changed.',
              fr: 'Ce serveur provient d’un paquet APM. Seules les valeurs des variables d’environnement sont modifiables.',
            })}
          </p>
        ) : null}
        {adding ? (
          <div>
            <label className="block text-xs text-text-secondary mb-1">{t({ en: 'Name', fr: 'Nom' })}</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. filesystem"
              className="w-full px-2 py-1.5 bg-bg-tertiary border border-border rounded text-sm font-mono focus:outline-none focus:ring-1 focus:ring-accent-primary"
            />
          </div>
        ) : null}
        <McpServerFormFields formData={form} onChange={setForm} lockStructure={apm} />
        {error && <ErrorBanner message={error} />}
        <McpFormActions
          saving={saving}
          saveLabel={adding ? t({ en: 'Add', fr: 'Ajouter' }) : t({ en: 'Save', fr: 'Enregistrer' })}
          savingLabel={adding ? t({ en: 'Adding...', fr: 'Ajout…' }) : t({ en: 'Saving...', fr: 'Enregistrement…' })}
          onCancel={onClose}
          onSave={() => void save()}
        />
      </div>
    </Modal>
  )
}
