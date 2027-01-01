import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../../hooks/useT'
import { useEscapeClose } from '../../hooks/useEscapeClose'
import { ModalDepthContext } from '../../lib/modalStack'
import { ScrollArea } from '../shared/ScrollArea'
import { CloseButton } from '../shared/IconButton'
import { CustomizationsPageContent } from './CustomizationsPages'
import { useCustomizationsCounts, type CustomizationsPage } from './useCustomizationsCounts'
import { usePlugins } from '../../hooks/usePlugins'
import { useLocalizedString } from '../../hooks/useLocalizedString'
import { useProjects } from '../../hooks/useProjects'

export type { CustomizationsPage }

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
  'mcpSession',
  'skills',
  'instructions',
  'agents',
  'commands',
  'workflows',
  'scripts',
  'hooks',
  'tools',
  'workspace',
  'dangerLevel',
  'apm',
]

export function CustomizationsModal({ isOpen, onClose, initialPage = 'plugins', workdir }: CustomizationsModalProps) {
  const t = useT()
  const loc = useLocalizedString()
  const [page, setPage] = useState<CustomizationsPage>(initialPage)
  const counts = useCustomizationsCounts(workdir, isOpen)
  const { projects } = useProjects()
  const { contributions } = usePlugins()
  // The tabs the project settings modal shows for plugins (Multi-Repo, …), same order.
  const projectPluginTabs = (contributions.settingsTabs ?? [])
    .filter((tab) => tab.scope === 'project')
    .sort((a, b) => (a.order ?? 50) - (b.order ?? 50))
  const projectFromWorkdir = workdir
    ? (projects.find((p) => p.workdir === workdir) ?? projects.find((p) => workdir.startsWith(p.workdir + '/')))
    : undefined
  const projectName = projectFromWorkdir?.name ?? workdir?.split('/').filter(Boolean).pop()

  useEffect(() => {
    if (isOpen) setPage(initialPage)
  }, [isOpen, initialPage])

  const depth = useEscapeClose(isOpen, onClose)

  if (!isOpen || typeof document === 'undefined') return null

  const labels: Record<string, string> = {
    browse: t({ en: 'Browse', fr: 'Parcourir' }),
    plugins: t({ en: 'Plugins', fr: 'Plugins' }),
    canvases: t({ en: 'Canvases', fr: 'Canevas' }),
    mcp: t({ en: 'MCP Servers (project)', fr: 'Serveurs MCP (projet)' }),
    mcpSession: t({ en: 'MCP Servers (conversation)', fr: 'Serveurs MCP (conversation)' }),
    skills: t({ en: 'Skills', fr: 'Compétences' }),
    instructions: t({ en: 'Instructions', fr: 'Instructions' }),
    agents: t({ en: 'Agents', fr: 'Agents' }),
    hooks: t({ en: 'Hooks', fr: 'Hooks' }),
    commands: t({ en: 'Commands', fr: 'Commandes' }),
    workflows: t({ en: 'Workflows', fr: 'Workflows' }),
    scripts: t({ en: 'Scripts', fr: 'Scripts' }),
    tools: t({ en: 'Tools', fr: 'Outils' }),
    workspace: t({ en: 'Workspace', fr: 'Workspace' }),
    dangerLevel: t({ en: 'Default Danger Level', fr: 'Niveau de danger par défaut' }),
    apm: t({ en: 'APM', fr: 'APM' }),
  }

  const tabs: CustomizationsPage[] = [
    ...PAGE_ORDER,
    ...projectPluginTabs.map((tab) => `plugin:${tab.pluginId}:${tab.id}` as CustomizationsPage),
  ]

  return createPortal(
    <ModalDepthContext.Provider value={depth}>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
        <div
          role="dialog"
          aria-label={t({ en: 'Customizations', fr: 'Personnalisations' })}
          data-testid="customizations-modal"
          className="relative w-full max-w-5xl h-[85vh] bg-bg-secondary border border-border rounded shadow-xl flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h2 className="flex items-baseline gap-2 text-base font-semibold text-text-primary min-w-0">
              <span>{t({ en: 'Customizations', fr: 'Personnalisations' })}</span>
              {projectName ? (
                <span
                  className="text-sm font-normal text-text-muted truncate"
                  data-testid="customizations-project-name"
                >
                  {projectName}
                </span>
              ) : null}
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
              {tabs.map((item) => {
                const active = page === item
                const count = counts[item]
                const pluginTab = projectPluginTabs.find((tab) => `plugin:${tab.pluginId}:${tab.id}` === item)
                const label = pluginTab ? loc(pluginTab.label) : (labels[item] ?? item)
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
                    <span>{label}</span>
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
      </div>
    </ModalDepthContext.Provider>,
    document.body,
  )
}
