import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../../hooks/useT'
import { useResource } from '../../hooks/useResource'
import { usePlugins } from '../../hooks/usePlugins'
import { ScrollArea } from '../shared/ScrollArea'
import { CloseButton } from '../shared/IconButton'
import {
  projectMcpServersResource,
  skillsResource,
  instructionsResource,
  agentsResource,
  agentToolsResource,
  pluginRegistryResource,
} from '../../lib/resources'
import { CustomizationsPageContent } from './CustomizationsPages'

export type CustomizationsPage =
  'browse' | 'plugins' | 'canvases' | 'mcp' | 'skills' | 'instructions' | 'agents' | 'hooks' | 'tools'

interface CustomizationsModalProps {
  isOpen: boolean
  onClose: () => void
  initialPage?: CustomizationsPage
  workdir?: string
}

const PAGE_ORDER: CustomizationsPage[] = [
  'browse',
  'plugins',
  'canvases',
  'mcp',
  'skills',
  'instructions',
  'agents',
  'hooks',
  'tools',
]

export function CustomizationsModal({ isOpen, onClose, initialPage = 'plugins', workdir }: CustomizationsModalProps) {
  const t = useT()
  const [page, setPage] = useState<CustomizationsPage>(initialPage)
  const { plugins } = usePlugins()
  const { data: mcpServers } = useResource(projectMcpServersResource, workdir ?? '')
  const { data: skillsData } = useResource(skillsResource, workdir)
  const { data: instructions } = useResource(instructionsResource, workdir)
  const { data: agentsData } = useResource(agentsResource, workdir)
  const { data: toolsData } = useResource(agentToolsResource, workdir)
  const { data: registry } = useResource(pluginRegistryResource)

  useEffect(() => {
    if (isOpen) setPage(initialPage)
  }, [isOpen, initialPage])

  useEffect(() => {
    if (!isOpen) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [isOpen, onClose])

  if (!isOpen || typeof document === 'undefined') return null

  const skillCount =
    (skillsData?.projectItems.length ?? 0) + (skillsData?.userItems.length ?? 0) + (skillsData?.defaults.length ?? 0)
  const agentCount =
    (agentsData?.projectItems.length ?? 0) + (agentsData?.userItems.length ?? 0) + (agentsData?.defaults.length ?? 0)
  const instructionsCount = instructions?.length ?? 0
  const toolsCount = toolsData?.length ?? 0
  const registryCount = registry?.plugins?.length ?? 0

  const counts: Record<CustomizationsPage, number | undefined> = {
    browse: registryCount,
    plugins: plugins.length,
    canvases: undefined,
    mcp: (mcpServers ?? []).length,
    skills: skillCount,
    instructions: instructionsCount,
    agents: agentCount,
    hooks: undefined,
    tools: toolsCount,
  }

  const labels: Record<CustomizationsPage, string> = {
    browse: t({ en: 'Browse', fr: 'Parcourir' }),
    plugins: t({ en: 'Plugins', fr: 'Plugins' }),
    canvases: t({ en: 'Canvases', fr: 'Canevas' }),
    mcp: t({ en: 'MCP Servers', fr: 'Serveurs MCP' }),
    skills: t({ en: 'Skills', fr: 'Compétences' }),
    instructions: t({ en: 'Instructions', fr: 'Instructions' }),
    agents: t({ en: 'Agents', fr: 'Agents' }),
    hooks: t({ en: 'Hooks', fr: 'Hooks' }),
    tools: t({ en: 'Tools', fr: 'Outils' }),
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-label={t({ en: 'Customizations', fr: 'Personnalisations' })}
        data-testid="customizations-modal"
        className="relative w-full max-w-5xl h-[85vh] bg-bg-secondary border border-border rounded shadow-xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h2 className="text-base font-semibold text-text-primary">
            {t({ en: 'Customizations', fr: 'Personnalisations' })}
          </h2>
          <CloseButton
            onClick={onClose}
            aria-label={t({ en: 'Close', fr: 'Fermer' })}
            iconSize="w-5 h-5"
            className="shrink-0"
          />
        </div>
        <div className="flex flex-1 min-h-0">
          <nav className="w-48 shrink-0 border-r border-border py-2 overflow-y-auto" role="tablist">
            {PAGE_ORDER.map((item) => {
              const active = page === item
              const count = counts[item]
              return (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`customizations-tab-${item}`}
                  onClick={() => setPage(item)}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-sm text-left transition-colors ${
                    active
                      ? 'bg-bg-tertiary text-text-primary font-medium'
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
                  }`}
                >
                  <span>{labels[item]}</span>
                  {count !== undefined ? <span className="text-xs text-text-muted">{count}</span> : null}
                </button>
              )
            })}
          </nav>
          <ScrollArea className="flex-1 min-h-0">
            <div className="p-6">
              <CustomizationsPageContent page={page} workdir={workdir} onClose={onClose} />
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>,
    document.body,
  )
}
