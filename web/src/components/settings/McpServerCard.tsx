import { useState } from 'react'
import { Toggle } from '../shared/Toggle'
import { ApmBadge } from './ApmBadge'
import { ChevronDownIcon, PencilIcon, ReloadIcon } from '../shared/icons'
import { XCloseSmallIcon } from '../shared/icons/XCloseIcon'
import { McpServerIcon } from '../shared/McpServerIcon'
import { formatTokens } from '../../lib/mcp-utils'
import type { McpServerInfo } from '../../lib/resources'
import { useT } from '../../hooks/useT'

interface McpServerCardTool {
  name: string
  description?: string
  estimatedTokens: number
  enabled: boolean
}

/** Tool name without the `<server>_` prefix: the server is already shown on the card header. */
function toolLabel(serverName: string, toolName: string): string {
  const prefix = `${serverName}_`
  return toolName.startsWith(prefix) ? toolName.slice(prefix.length) : toolName
}

interface McpServerCardProps {
  server: McpServerInfo
  expanded: boolean
  onToggleExpand: (name: string) => void
  serverToggleEnabled: boolean
  onServerToggle: () => void
  tools: McpServerCardTool[]
  onToolToggle: (toolName: string) => void
  statusDot: string
  statusColor: string
  actions?: React.ReactNode
  authPanel?: React.ReactNode
  /** Managed elsewhere (project settings): show state, hide toggles and settings. */
  readOnly?: boolean
  /** Turn every tool of this server on or off at once. */
  onToggleAllTools?: (enabled: boolean) => void
  /** Show the tools of this server without letting the caller toggle them. */
  toolsReadOnly?: boolean
  /** Reconnect this server (re-runs tools/list). Hidden when the caller cannot act on it. */
  onReload?: () => Promise<void> | void
  /** Edit this server's configuration. */
  onEdit?: () => void
  /** Remove this server. */
  onDelete?: () => void
}

export function McpServerCard({
  server,
  expanded,
  onToggleExpand,
  serverToggleEnabled,
  onServerToggle,
  tools,
  onToolToggle,
  statusDot,
  statusColor,
  actions,
  authPanel,
  readOnly = false,
  onReload,
  onEdit,
  onDelete,
  onToggleAllTools,
  toolsReadOnly = false,
}: McpServerCardProps) {
  const t = useT()
  const [expandedDescs, setExpandedDescs] = useState<Set<string>>(new Set())
  const [reloading, setReloading] = useState(false)
  const name = server.name
  const reload = async () => {
    if (!onReload || reloading) return
    setReloading(true)
    try {
      await onReload()
    } finally {
      setReloading(false)
    }
  }
  const activeTokens = tools.filter((tool) => tool.enabled).reduce((sum, tool) => sum + tool.estimatedTokens, 0)
  return (
    <div key={name} className="rounded border border-border bg-bg-tertiary overflow-hidden">
      <div className="flex items-start justify-between p-3 hover:bg-bg-primary/50 transition-colors">
        <div className="min-w-0 flex-1 cursor-pointer" onClick={() => onToggleExpand(name)}>
          <div className="flex items-center gap-2 min-w-0">
            <span className={`text-sm ${statusColor}`}>{statusDot}</span>
            <McpServerIcon icon={server.config.icon} />
            <span className="text-sm font-medium text-text-primary">{name}</span>
            {server.source === 'apm' && <ApmBadge />}
            <span className="text-xs text-text-muted">{server.config.transport}</span>
            <span className="text-xs text-text-muted">
              {t(
                { en: '({{active}}/{{count}} tools)', fr: '({{active}}/{{count}} outils)' },
                { active: tools.filter((tool) => tool.enabled).length, count: tools.length },
              )}
            </span>
            <span className="text-xs text-text-muted">
              {t({ en: '{{tokens}} tokens', fr: '{{tokens}} tokens' }, { tokens: formatTokens(activeTokens) })}
            </span>
          </div>
          {server.config.description && (
            <p className="text-xs text-text-muted mt-1 whitespace-pre-wrap break-words">{server.config.description}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {!readOnly && onReload ? (
            <button
              type="button"
              onClick={() => void reload()}
              disabled={reloading}
              aria-label={t({ en: 'Reload {{name}}', fr: 'Recharger {{name}}' }, { name })}
              title={t({ en: 'Reload MCP server', fr: 'Recharger le serveur MCP' })}
              className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-primary transition-colors disabled:opacity-50"
            >
              <ReloadIcon className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
            </button>
          ) : null}
          {!readOnly && onEdit ? (
            <button
              type="button"
              onClick={onEdit}
              aria-label={t({ en: 'Edit {{name}}', fr: 'Modifier {{name}}' }, { name })}
              title={t({ en: 'Edit MCP server', fr: 'Modifier le serveur MCP' })}
              className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-primary transition-colors"
            >
              <PencilIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
          {!readOnly && onDelete ? (
            <button
              type="button"
              onClick={onDelete}
              aria-label={t({ en: 'Remove {{name}}', fr: 'Supprimer {{name}}' }, { name })}
              title={t({ en: 'Remove MCP server', fr: 'Supprimer le serveur MCP' })}
              className="p-1 rounded text-text-muted hover:text-accent-error hover:bg-bg-primary transition-colors"
            >
              <XCloseSmallIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
          {!readOnly && <Toggle enabled={serverToggleEnabled} onClick={onServerToggle} label={server.name} />}
          {!readOnly && actions}
          <span className="text-xs text-text-muted">{expanded ? '▲' : '▼'}</span>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-border px-3 py-2 space-y-1.5">
          {server.config.command && (
            <div className="text-xs text-text-muted font-mono">
              {server.config.command} {server.config.args?.join(' ') ?? ''}
            </div>
          )}
          {server.config.url && <div className="text-xs text-text-muted font-mono">{server.config.url}</div>}
          {!readOnly && authPanel}
          {tools.length === 0 ? (
            <div className="text-xs text-text-muted">
              {t({ en: 'No tools available', fr: 'Aucun outil disponible' })}
            </div>
          ) : (
            <div className="space-y-1">
              {!readOnly && !toolsReadOnly && onToggleAllTools ? (
                <div className="flex items-center justify-between pb-1 border-b border-border/40">
                  <span className="text-xs text-text-muted">{t({ en: 'All tools', fr: 'Tous les outils' })}</span>
                  <Toggle
                    enabled={tools.every((tool) => tool.enabled)}
                    onClick={() => onToggleAllTools(!tools.every((tool) => tool.enabled))}
                    label={t(
                      { en: 'Toggle all tools of {{name}}', fr: 'Basculer tous les outils de {{name}}' },
                      { name },
                    )}
                  />
                </div>
              ) : null}
              {tools.map((tool) => (
                <div key={tool.name} className="py-1">
                  <div className="flex items-center justify-between">
                    <div className="min-w-0 flex-1 mr-2">
                      <span className="text-xs text-text-primary font-mono">{toolLabel(server.name, tool.name)}</span>
                      {tool.description && tool.description.length > 80 ? (
                        <button
                          onClick={() => {
                            const key = tool.name
                            setExpandedDescs((prev) => {
                              const next = new Set(prev)
                              if (next.has(key)) next.delete(key)
                              else next.add(key)
                              return next
                            })
                          }}
                          className="inline-flex items-center gap-0.5 text-xs text-text-muted hover:text-text-primary transition-colors ml-2"
                        >
                          <span className="truncate max-w-[300px]">{tool.description}</span>
                          <ChevronDownIcon
                            rotate={expandedDescs.has(tool.name) ? 180 : 0}
                            className="w-3 h-3 flex-shrink-0"
                          />
                        </button>
                      ) : tool.description ? (
                        <span className="text-xs text-text-muted ml-2">{tool.description}</span>
                      ) : null}
                    </div>
                    <span className="text-xs text-text-muted mr-2 flex-shrink-0">
                      {formatTokens(tool.estimatedTokens)}
                    </span>
                    {!readOnly && !toolsReadOnly && (
                      <Toggle enabled={tool.enabled} onClick={() => onToolToggle(tool.name)} label={tool.name} />
                    )}
                  </div>
                  {tool.description && tool.description.length > 80 && expandedDescs.has(tool.name) && (
                    <div className="text-xs text-text-muted mt-1 ml-1">{tool.description}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
