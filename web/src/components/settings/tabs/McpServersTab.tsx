import { useState } from 'react'
import { authFetch } from '../../../lib/api'
import { useT } from '../../../hooks/useT'
import { Button } from '../../shared/Button'
import { Toggle } from '../../shared/Toggle'
import { mcpStatusColor, mcpStatusDot, mcpOAuthAvailable } from '../../../lib/mcp-utils'
import {
  SETTINGS_KEYS,
  setSetting,
  reloadMcpServer,
  mcpServersResource,
  projectMcpServersByProjectResource,
  type McpServerInfo,
} from '../../../lib/resources'
import { useSetting } from '../../../hooks/useSetting'
import { useResource } from '../../../hooks/useResource'
import { CRUDListView } from '../CRUDListView'
import { useConfirmDialog, ErrorBanner } from '../CRUDModal'
import { McpServerCard } from '../McpServerCard'
import { McpServerEditModal } from '../McpServerEditModal'
import { McpOAuthPanel } from './ToolsTab'

export function McpServersTab() {
  const t = useT()
  const perSessionMcpSetting = useSetting(SETTINGS_KEYS.FEATURES_PER_SESSION_MCP).value

  const { data: rawServers, loading, refresh: refreshServers } = useResource(mcpServersResource)
  const servers = rawServers ?? []
  const { data: rawProjectServers } = useResource(projectMcpServersByProjectResource)
  const projectServers = rawProjectServers ?? []
  const [showAddForm, setShowAddForm] = useState(false)
  const [editingServer, setEditingServer] = useState<McpServerInfo | null>(null)
  const [expandedServers, setExpandedServers] = useState<Set<string>>(new Set())
  const [mcpError, setMcpError] = useState('')
  const { requestDelete, clearConfirm, isConfirming } = useConfirmDialog()

  const toggleExpand = (name: string) => {
    setExpandedServers((prev) => {
      const next = new Set(prev)
      if (next.has(name)) {
        next.delete(name)
        return next
      }
      next.add(name)
      return next
    })
  }

  const handleEdit = (server: McpServerInfo) => {
    setMcpError('')
    setEditingServer(server)
  }

  const assertOk = async (res: Response, fallbackMessage: string) => {
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error((data as { error?: string }).error ?? fallbackMessage)
    }
  }

  const updateServerOptimistic = async (
    optimisticServers: McpServerInfo[],
    url: string,
    body: Record<string, unknown>,
    fallbackMessage: string,
  ) => {
    const previousServers = servers
    mcpServersResource.write(optimisticServers)
    try {
      const res = await authFetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      await assertOk(res, fallbackMessage)
      setMcpError('')
    } catch (err) {
      mcpServersResource.write(previousServers)
      setMcpError(err instanceof Error ? err.message : String(err))
    }
  }

  const mapServerTools = (
    serverName: string,
    updateTool: (tool: McpServerInfo['tools'][number]) => McpServerInfo['tools'][number],
  ) =>
    servers.map((s) => {
      if (s.name !== serverName) return s
      const tools = s.tools.map(updateTool)
      const estimatedTokens = tools.filter((tool) => tool.enabled).reduce((sum, tool) => sum + tool.estimatedTokens, 0)
      return { ...s, tools, estimatedTokens }
    })

  const handleRemove = async (name: string) => {
    try {
      const res = await authFetch(`/api/mcp/servers/${encodeURIComponent(name)}`, { method: 'DELETE' })
      await assertOk(res, t({ en: 'Failed to remove server', fr: 'Échec de la suppression du serveur' }))
      clearConfirm()
      setMcpError('')
      await refreshServers()
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleToggleTool = async (serverName: string, toolName: string, enabled: boolean) => {
    await updateServerOptimistic(
      mapServerTools(serverName, (tool) => (tool.name === toolName ? { ...tool, enabled } : tool)),
      `/api/mcp/servers/${encodeURIComponent(serverName)}/tools/${encodeURIComponent(toolName)}`,
      { enabled },
      t({ en: 'Failed to toggle tool', fr: 'Échec de l’activation/désactivation de l’outil' }),
    )
  }

  const handleToggleServer = async (serverName: string, newDisabled: boolean) => {
    await updateServerOptimistic(
      servers.map((s) => (s.name === serverName ? { ...s, config: { ...s.config, disabled: newDisabled } } : s)),
      `/api/mcp/servers/${encodeURIComponent(serverName)}`,
      { disabled: newDisabled },
      t({ en: 'Failed to toggle server', fr: 'Échec de l’activation/désactivation du serveur' }),
    )
  }

  const handleToggleAllTools = async (serverName: string, enabled: boolean) => {
    const server = servers.find((s) => s.name === serverName)
    if (!server) return
    const enabledTools = enabled ? server.tools.map((tool) => tool.name) : []
    await updateServerOptimistic(
      mapServerTools(serverName, (tool) => ({ ...tool, enabled })),
      `/api/mcp/servers/${encodeURIComponent(serverName)}`,
      { disabledTools: enabledTools },
      t({ en: 'Failed to toggle tools', fr: 'Échec de l’activation/désactivation des outils' }),
    )
  }

  const handleReloadServer = async (serverName: string) => {
    const result = await reloadMcpServer(serverName)
    setMcpError(result.ok ? '' : (result.error ?? t({ en: 'Reload failed', fr: 'Échec du rechargement' })))
    await refreshServers()
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-text-primary" data-testid="mcp-servers-heading">
          {t({ en: 'MCP Servers', fr: 'Serveurs MCP' })}
        </h3>
        <Button variant="primary" size="sm" onClick={() => setShowAddForm(true)}>
          {t({ en: '+ Add Server', fr: '+ Ajouter un serveur' })}
        </Button>
      </div>
      <p className="text-sm text-text-muted mb-3">
        {t({
          en: "MCP servers provide external tools that extend OpenFox's capabilities.",
          fr: 'Les serveurs MCP fournissent des outils externes qui étendent les capacités d’OpenFox.',
        })}
      </p>
      <div className="flex items-center justify-between py-2">
        <div className="flex-1">
          <span className="text-sm text-text-primary">
            {t({
              en: 'Show customizations button in chat bar',
              fr: 'Afficher le bouton de personnalisations dans la barre de chat',
            })}
          </span>
        </div>
        <Toggle
          enabled={perSessionMcpSetting === 'true'}
          onClick={() =>
            void setSetting(SETTINGS_KEYS.FEATURES_PER_SESSION_MCP, perSessionMcpSetting === 'true' ? 'false' : 'true')
          }
        />
      </div>
      {mcpError && <ErrorBanner message={mcpError} />}

      <CRUDListView
        loading={loading}
        hasItems={servers.length > 0}
        loadingLabel={t({ en: 'Loading MCP servers...', fr: 'Chargement des serveurs MCP…' })}
        emptyLabel={t({ en: 'No MCP servers configured.', fr: 'Aucun serveur MCP configuré.' })}
      >
        {servers.map((server) => {
          const actions = expandedServers.has(server.name) ? (
            isConfirming(server.name, 'delete') ? (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    handleRemove(server.name)
                  }}
                  className="px-2 py-1 rounded text-xs font-medium hover:opacity-90 transition-colors bg-accent-error/20 text-accent-error hover:bg-accent-error/30"
                >
                  {t({ en: 'Delete', fr: 'Supprimer' })}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    clearConfirm()
                  }}
                  className="px-2 py-1 rounded text-xs text-text-muted hover:bg-bg-primary transition-colors"
                >
                  {t({ en: 'Cancel', fr: 'Annuler' })}
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    handleEdit(server)
                  }}
                  className="px-2 py-1 rounded text-xs font-medium text-text-muted hover:text-text-primary hover:bg-bg-primary transition-colors"
                >
                  {t({ en: 'Edit', fr: 'Modifier' })}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    requestDelete(server.name)
                  }}
                  className="px-2 py-1 rounded text-xs font-medium text-accent-error/80 hover:text-accent-error hover:bg-accent-error/10 transition-colors"
                >
                  {t({ en: 'Remove', fr: 'Supprimer' })}
                </button>
              </>
            )
          ) : null

          const errorEl =
            server.status === 'error' && server.error ? (
              <span className="text-xs text-accent-error truncate max-w-[200px]" title={server.error}>
                {server.error}
              </span>
            ) : null

          return (
            <McpServerCard
              key={server.name}
              server={server}
              expanded={expandedServers.has(server.name)}
              onToggleExpand={toggleExpand}
              serverToggleEnabled={!server.config.disabled}
              onServerToggle={() => handleToggleServer(server.name, !server.config.disabled)}
              onReload={() => handleReloadServer(server.name)}
              onToggleAllTools={(enabled) => void handleToggleAllTools(server.name, enabled)}
              tools={server.tools}
              onToolToggle={(toolName) =>
                handleToggleTool(server.name, toolName, !server.tools.find((tool) => tool.name === toolName)?.enabled)
              }
              statusDot={mcpStatusDot(server.status)}
              statusColor={mcpStatusColor(server.status)}
              authPanel={
                mcpOAuthAvailable(server.config) ? (
                  <McpOAuthPanel
                    serverName={server.name}
                    clientNameHint={server.config.oauthClientName}
                    onChanged={refreshServers}
                  />
                ) : null
              }
              actions={
                <>
                  {errorEl}
                  {actions}
                </>
              }
            />
          )
        })}
      </CRUDListView>

      {projectServers.length > 0 && (
        <div className="mt-6">
          <h4 className="text-sm font-medium text-text-primary mb-1">
            {t({ en: 'Project MCP Servers (APM)', fr: 'Serveurs MCP des projets (APM)' })}
          </h4>
          <p className="text-sm text-text-muted mb-3">
            {t({
              en: 'Added by APM packages installed in each project. Toggle and remove them from the project APM settings.',
              fr: 'Ajoutés par les paquets APM installés dans chaque projet. Activez-les et supprimez-les depuis les réglages APM du projet.',
            })}
          </p>
          <div className="space-y-4">
            {Array.from(
              projectServers.reduce((byProject, server) => {
                const key = server.projectWorkdir ?? ''
                const list = byProject.get(key) ?? []
                list.push(server)
                byProject.set(key, list)
                return byProject
              }, new Map<string, McpServerInfo[]>()),
            ).map(([workdir, group]) => (
              <div key={workdir}>
                <div className="text-xs font-medium text-text-secondary mb-1">{group[0]?.projectName ?? workdir}</div>
                <div className="space-y-2">
                  {group.map((server) => (
                    <McpServerCard
                      key={`${workdir}:${server.name}`}
                      server={server}
                      expanded={expandedServers.has(`project:${workdir}:${server.name}`)}
                      onToggleExpand={() => toggleExpand(`project:${workdir}:${server.name}`)}
                      serverToggleEnabled={!server.config.disabled}
                      onServerToggle={() => undefined}
                      tools={server.tools}
                      onToolToggle={() => undefined}
                      statusDot={mcpStatusDot(server.status)}
                      statusColor={mcpStatusColor(server.status)}
                      readOnly
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showAddForm && (
        <McpServerEditModal
          server={null}
          onClose={() => setShowAddForm(false)}
          onSaved={async () => {
            await refreshServers()
          }}
        />
      )}

      {editingServer && (
        <McpServerEditModal
          server={editingServer}
          onClose={() => setEditingServer(null)}
          onSaved={async () => {
            await refreshServers()
          }}
        />
      )}
    </div>
  )
}
