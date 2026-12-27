import { useState, useRef, useEffect, useCallback } from 'react'
import { ChevronDownIcon } from '../shared/icons'
import { useT } from '../../hooks/useT'
import { useSessionStore } from '../../stores/session'
import { useResource } from '../../hooks/useResource'
import { projectMcpServersResource } from '../../lib/resources'
import { formatTokens } from '../../lib/mcp-utils'
import { authFetch } from '../../lib/api'
import { useClickOutside } from '../../hooks/useClickOutside'
import { CustomizationsModal, type CustomizationsPage } from '../customizations/CustomizationsModal'

export function McpSelector({ initialPage = 'mcp' }: { initialPage?: CustomizationsPage } = {}) {
  const t = useT()
  const currentSession = useSessionStore((s) => s.currentSession)
  const sessionId = currentSession?.id
  const workdir = currentSession?.workdir
  const { data: serversData, refresh: refreshServers } = useResource(projectMcpServersResource, workdir ?? '')
  const servers = serversData ?? []
  const [isOpen, setIsOpen] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [sessionDisabledServers, setSessionDisabledServers] = useState<Set<string>>(new Set())
  const dropdownRef = useRef<HTMLDivElement>(null)

  const fetchSessionOverrides = useCallback(async () => {
    if (!sessionId) return
    try {
      // Authorized transient read: session MCP overrides are refetched on the mcp-servers-changed event and on hover, then merged into local state.
      const res = await authFetch(`/api/sessions/${sessionId}/mcp/overrides`)
      if (res.ok) {
        const data = await res.json()
        setSessionDisabledServers(new Set(data.disabledServers ?? []))
      }
    } catch {
      // ignore
    }
  }, [sessionId])

  const refresh = useCallback(async () => {
    await refreshServers()
    await fetchSessionOverrides()
  }, [refreshServers, fetchSessionOverrides])

  useEffect(() => {
    const handler = () => refresh()
    window.addEventListener('mcp-servers-changed', handler)
    return () => window.removeEventListener('mcp-servers-changed', handler)
  }, [refresh])

  useEffect(() => {
    fetchSessionOverrides()
  }, [fetchSessionOverrides])

  useEffect(() => {
    if (isOpen) {
      fetchSessionOverrides()
    }
  }, [isOpen, fetchSessionOverrides])

  useClickOutside(dropdownRef, () => setIsOpen(false))

  const isServerEffectiveDisabled = (server: { name: string }) => sessionDisabledServers.has(server.name)

  const connected = servers.filter((s) => s.status === 'connected' && !isServerEffectiveDisabled(s))
  const connectedCount = connected.length
  const totalTokens = connected.reduce((sum, s) => sum + s.estimatedTokens, 0)

  const overlay = (
    <div className="absolute bottom-full mb-1 right-0 min-w-64 max-w-[90vw] rounded-lg border border-border bg-bg-secondary shadow-lg z-50 overflow-hidden">
      <div className="px-4 py-3 text-sm text-text-muted text-center">
        {servers.length === 0
          ? t({ en: 'No MCP servers configured', fr: 'Aucun serveur MCP configuré' })
          : t(
              { en: '{{count}} MCP server(s) available', fr: '{{count}} serveur(s) MCP disponible(s)' },
              { count: servers.length },
            )}
      </div>
      <div className="border-t border-border px-4 py-2 text-xs text-text-muted">
        {t(
          { en: '{{count}} server(s) configured', fr: '{{count}} serveur(s) configuré(s)' },
          { count: servers.length },
        )}
      </div>
    </div>
  )

  return (
    <div className="relative" ref={dropdownRef}>
      <div
        onMouseEnter={() => {
          setIsOpen(true)
          fetchSessionOverrides()
        }}
        onMouseLeave={() => setIsOpen(false)}
      >
        <button
          type="button"
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onClick={() => {
            setIsOpen(false)
            setIsModalOpen(true)
          }}
          aria-haspopup="dialog"
          className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-bg-tertiary transition-colors"
          title={
            connectedCount > 0
              ? t(
                  { en: '{{count}} MCP server(s) active', fr: '{{count}} serveur(s) MCP actif(s)' },
                  { count: connectedCount },
                )
              : t({ en: 'No MCP server active', fr: 'Aucun serveur MCP actif' })
          }
        >
          <span className="text-sm text-accent-primary whitespace-nowrap">
            {connectedCount > 0 ? `● ${connectedCount} MCP (${formatTokens(totalTokens)})` : 'MCP'}
          </span>
          <ChevronDownIcon className="w-3 h-3 text-text-muted transition-transform" rotate={isOpen ? 180 : 0} />
        </button>
      </div>

      {isOpen && overlay}

      <CustomizationsModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        initialPage={initialPage}
        workdir={workdir}
      />
    </div>
  )
}
