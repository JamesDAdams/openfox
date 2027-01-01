import { ScrollArea } from '../../shared/ScrollArea'
import { useState, useRef, useEffect } from 'react'
import { FormField, ErrorBanner } from '../CRUDModal'
import { DropdownMenu } from '../../shared/DropdownMenu'
import { Input } from '../../shared/Input'
import { ModelPicker } from '../../shared/ModelPicker'
import { Toggle } from '../../shared/Toggle'
import { SettingsTabs, type SettingsTabItem } from '../SettingsTabs'
import { AgentConfigFields } from './AgentConfigFields'
import { AutoSkillsList } from '../AutoSkillsList'
import { McpServerCard } from '../McpServerCard'
import { parseAllowedTools, serializeTools } from './tools'
import type { Provider } from '../../../stores/config'
import type { McpServerInfo } from '../../../lib/resources'
import { formatTokens, mcpStatusColor, mcpStatusDot } from '../../../lib/mcp-utils'
import type { PluginAgentTypeView } from '@shared/plugin.js'
import { useT } from '../../../hooks/useT'

interface AgentFormProps {
  formName: string
  formId: string
  formDescription: string
  formSubagent: boolean
  formTools: string[]
  formSkills?: string[]
  availableSkills?: import('../../../lib/skills-actions').SkillInfo[]
  onSkillsChange?: (skills: string[]) => void
  formColor: string
  formModel: string | undefined
  formPrompt: string
  formError: string
  isReadOnly: boolean
  availableTools: {
    name: string
    description?: string
    estimatedTokens?: number
    actions: string[]
    topLevelOnly?: boolean
    isMcp?: boolean
    mcpServer?: string
    defaultAgents?: string[]
  }[]
  /** MCP servers (with their tools), listed in the MCP tab even when they expose no tool. */
  mcpServers?: McpServerInfo[]
  providers: Provider[]
  /** Plugin-contributed agent types, listed next to Agent / Sub-agent. */
  agentTypes?: PluginAgentTypeView[]
  /** Selected plugin agent type id, when the agent is backed by a plugin engine. */
  formType?: string
  /** Values for the agent type's configFields. */
  formConfig?: Record<string, string | number | boolean>
  onConfigChange?: (key: string, value: string | number | boolean) => void
  onNameChange: (name: string) => void
  onIdChange: (id: string) => void
  onDescriptionChange: (desc: string) => void
  onSubagentChange: (subagent: boolean) => void
  onToolsChange: (tools: string[]) => void
  onColorChange: (color: string) => void
  onModelChange: (model: string | undefined) => void
  onPromptChange: (prompt: string) => void
  onTypeChange?: (type: string | undefined) => void
}

type AgentFormTab = 'general' | 'tools' | 'mcp' | 'skills'

/** Searchable list of MCP servers shown when the MCP mode is "partial". */
function McpPartialServers({
  servers,
  granularTools,
  isReadOnly,
  onSetToolsEnabled,
}: {
  servers: McpServerInfo[]
  granularTools: Map<string, Set<string>>
  isReadOnly: boolean
  onSetToolsEnabled: (toolNames: string[], enabled: boolean) => void
}) {
  const t = useT()
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const query = search.trim().toLowerCase()

  const prefixedName = (server: McpServerInfo, toolName: string) => `${server.name}_${toolName}`
  const visibleServers = query
    ? servers.filter(
        (server) =>
          server.name.toLowerCase().includes(query) ||
          server.tools.some((tool) => prefixedName(server, tool.name).toLowerCase().includes(query)),
      )
    : servers

  const toggleExpand = (name: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  return (
    <div className="space-y-2 p-3">
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t({ en: 'Search MCP tools...', fr: 'Rechercher des outils MCP...' })}
        className="w-full px-2 py-1 text-xs bg-bg-primary border border-border rounded font-mono focus:outline-none focus:ring-1 focus:ring-accent-primary"
      />
      {visibleServers.map((server) => {
        const names = server.tools.map((tool) => prefixedName(server, tool.name))
        const allEnabled = names.length > 0 && names.every((name) => granularTools.has(name))
        return (
          <McpServerCard
            key={server.name}
            server={server}
            expanded={query.length > 0 || expanded.has(server.name)}
            onToggleExpand={toggleExpand}
            serverToggleEnabled={allEnabled}
            onServerToggle={() => onSetToolsEnabled(names, !allEnabled)}
            tools={server.tools.map((tool) => {
              const name = prefixedName(server, tool.name)
              return { ...tool, name, enabled: granularTools.has(name) }
            })}
            onToolToggle={(name) => onSetToolsEnabled([name], !granularTools.has(name))}
            statusDot={mcpStatusDot(server.status)}
            statusColor={mcpStatusColor(server.status)}
            readOnly={isReadOnly}
          />
        )
      })}
      {visibleServers.length === 0 && (
        <div className="px-1 py-2 text-xs text-text-muted">
          {t(
            servers.length === 0
              ? { en: 'No MCP servers connected.', fr: 'Aucun serveur MCP connecté.' }
              : { en: 'No MCP tools match your search.', fr: 'Aucun outil MCP ne correspond à votre recherche.' },
          )}
        </div>
      )}
    </div>
  )
}

export function AgentForm({
  formName,
  formId,
  formDescription,
  formSubagent,
  formTools,
  formSkills = [],
  availableSkills = [],
  onSkillsChange,
  formColor,
  formModel,
  formPrompt,
  formError,
  isReadOnly,
  availableTools,
  mcpServers = [],
  providers,
  agentTypes,
  formType,
  formConfig = {},
  onConfigChange = () => {},
  onNameChange,
  onIdChange,
  onDescriptionChange,
  onSubagentChange,
  onToolsChange,
  onColorChange,
  onModelChange,
  onPromptChange,
  onTypeChange,
}: AgentFormProps) {
  const t = useT()
  const [activeTab, setActiveTab] = useState<AgentFormTab>('general')
  const [toolSearch, setToolSearch] = useState('')
  const activeAgentType = (agentTypes ?? []).find((entry) => entry.id === formType)
  const engineOnly = activeAgentType?.hidesChatOptions === true
  const promptRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = promptRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [formPrompt, formSubagent, engineOnly, activeTab])
  const configFields = activeAgentType?.configFields ?? []
  const restrictedProviders = activeAgentType
    ? providers.filter((p) => activeAgentType.providerId === '*' || p.id === activeAgentType.providerId)
    : providers
  const allowedModels = activeAgentType?.models
  const modelAllowed = allowedModels?.length
    ? (_providerId: string, modelId: string) => allowedModels.includes(modelId)
    : undefined

  const granularTools = parseAllowedTools(formTools)
  const filteredTools = availableTools.filter((t) => !(formSubagent && t.topLevelOnly) && !t.isMcp)
  const mcpTools = availableTools.filter((t) => t.isMcp && !(formSubagent && t.topLevelOnly))

  const toggleToolAction = (toolName: string, action: string) => {
    const newGranular = new Map(granularTools)
    const current = newGranular.get(toolName) || new Set()
    const newActions = new Set(current)
    if (newActions.has(action)) {
      newActions.delete(action)
    } else {
      newActions.add(action)
    }
    if (newActions.size === 0) {
      newGranular.set(toolName, new Set())
    } else {
      newGranular.set(toolName, newActions)
    }
    onToolsChange(serializeTools(newGranular))
  }

  const toggleTool = (toolName: string) => {
    const newGranular = new Map(granularTools)
    if (newGranular.has(toolName)) {
      newGranular.delete(toolName)
    } else {
      newGranular.set(toolName, new Set())
    }
    onToolsChange(serializeTools(newGranular))
  }

  const setToolsEnabled = (toolNames: string[], enabled: boolean) => {
    const newGranular = new Map(granularTools)
    for (const name of toolNames) {
      if (enabled) {
        if (!newGranular.has(name)) newGranular.set(name, new Set())
      } else {
        newGranular.delete(name)
      }
    }
    onToolsChange(serializeTools(newGranular))
  }

  const allMcpToolNames = new Set(mcpTools.map((t) => t.name))
  const hasMcpNone = granularTools.has('__mcp_none__')
  const hasMcpSpecific = [...granularTools.keys()].some((k) => allMcpToolNames.has(k))
  const derivedMcpMode: 'all' | 'none' | 'partial' = hasMcpNone ? 'none' : hasMcpSpecific ? 'partial' : 'all'
  const [mcpModeOverride, setMcpModeOverride] = useState<'partial' | null>(null)
  const mcpMode: 'all' | 'none' | 'partial' =
    derivedMcpMode === 'all' && mcpModeOverride === 'partial' ? 'partial' : derivedMcpMode

  const setMcpMode = (mode: 'all' | 'none' | 'partial') => {
    const next = new Map(granularTools)
    for (const k of next.keys()) {
      if (k === '__mcp_none__' || allMcpToolNames.has(k)) {
        next.delete(k)
      }
    }
    if (mode === 'none') {
      next.set('__mcp_none__', new Set())
    }
    setMcpModeOverride(mode === 'partial' ? 'partial' : null)
    onToolsChange(serializeTools(next))
  }

  const showMcpTab = !engineOnly
  const toolQuery = toolSearch.trim().toLowerCase()
  const searchedTools = toolQuery
    ? filteredTools.filter(
        (tool) =>
          tool.name.toLowerCase().includes(toolQuery) || (tool.description ?? '').toLowerCase().includes(toolQuery),
      )
    : filteredTools
  const tabs: SettingsTabItem<AgentFormTab>[] = [
    { id: 'general', label: t({ en: 'General', fr: 'Général' }) },
    ...(!engineOnly ? [{ id: 'tools' as const, label: t({ en: 'Tools', fr: 'Outils' }) }] : []),
    ...(showMcpTab ? [{ id: 'mcp' as const, label: 'MCP' }] : []),
    { id: 'skills', label: t({ en: 'Skills', fr: 'Compétences' }) },
  ]
  const currentTab: AgentFormTab = tabs.some((tab) => tab.id === activeTab) ? activeTab : 'general'

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {formError && <ErrorBanner message={formError} />}

      {!engineOnly && (
        <SettingsTabs
          tabs={tabs}
          active={currentTab}
          onChange={setActiveTab}
          className="flex border-b border-border mb-3 flex-shrink-0"
        />
      )}

      <ScrollArea className="flex-1 min-h-0">
        {currentTab === 'general' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <FormField
                label={t({ en: 'Name', fr: 'Nom' })}
                value={formName}
                onChange={onNameChange}
                placeholder={t({ en: 'My Agent', fr: 'Mon agent' })}
                readOnly={isReadOnly}
              />
              <FormField
                label={t({ en: 'ID', fr: 'ID' })}
                value={formId}
                onChange={onIdChange}
                readOnly={true}
                placeholder="my_agent"
                hint={t({ en: '(read-only)', fr: '(lecture seule)' })}
                mono
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FormField
                label={t({ en: 'Description', fr: 'Description' })}
                value={formDescription}
                onChange={onDescriptionChange}
                placeholder={t({ en: 'What this agent does', fr: 'Ce que fait cet agent' })}
                readOnly={isReadOnly}
              />
              <div>
                <label className="block text-xs text-text-secondary mb-1">{t({ en: 'Type', fr: 'Type' })}</label>
                <div className="flex flex-wrap items-center gap-2 h-[34px]">
                  <button
                    onClick={() => {
                      if (isReadOnly) return
                      onTypeChange?.(undefined)
                      onSubagentChange(false)
                    }}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      !formSubagent && !formType
                        ? 'bg-accent-primary/25 text-accent-primary'
                        : 'bg-bg-tertiary text-text-muted hover:text-text-secondary'
                    } ${isReadOnly ? 'pointer-events-none opacity-60' : ''}`}
                  >
                    {t({ en: 'Agent', fr: 'Agent' })}
                  </button>
                  <button
                    onClick={() => {
                      if (isReadOnly) return
                      onTypeChange?.(undefined)
                      onSubagentChange(true)
                    }}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      formSubagent && !formType
                        ? 'bg-accent-primary/25 text-accent-primary'
                        : 'bg-bg-tertiary text-text-muted hover:text-text-secondary'
                    } ${isReadOnly ? 'pointer-events-none opacity-60' : ''}`}
                  >
                    {t({ en: 'Sub-agent', fr: 'Sous-agent' })}
                  </button>
                  {(agentTypes ?? []).map((agentType) => (
                    <button
                      key={agentType.id}
                      title={agentType.description ? t(agentType.description) : undefined}
                      onClick={() => !isReadOnly && onTypeChange?.(agentType.id)}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                        formType === agentType.id
                          ? 'bg-accent-primary/25 text-accent-primary'
                          : 'bg-bg-tertiary text-text-muted hover:text-text-secondary'
                      } ${isReadOnly ? 'pointer-events-none opacity-60' : ''}`}
                    >
                      {t(agentType.label)}
                    </button>
                  ))}
                  <div className="flex items-center gap-1.5 ml-auto">
                    <label className="text-xs text-text-secondary">{t({ en: 'Color', fr: 'Couleur' })}</label>
                    <input
                      type="color"
                      value={formColor}
                      onChange={(e) => !isReadOnly && onColorChange(e.target.value)}
                      disabled={isReadOnly}
                      className="w-6 h-6 rounded cursor-pointer border border-border bg-transparent"
                    />
                  </div>
                </div>
              </div>
            </div>

            {!isReadOnly && (
              <div>
                <label className="block text-xs text-text-secondary mb-1">
                  {t({ en: 'Model override', fr: 'Remplacement du modèle' })}
                </label>
                <ModelPicker
                  providers={restrictedProviders}
                  value={formModel}
                  onChange={onModelChange}
                  {...(modelAllowed ? { isModelAllowed: modelAllowed } : {})}
                  defaultLabel={t({ en: 'Default (global model)', fr: 'Défaut (modèle global)' })}
                />
                <p className="text-[10px] text-text-muted mt-0.5">
                  {t({
                    en: 'When set, this model will be used when this agent is active (overrides the session model).',
                    fr: 'Lorsqu’il est défini, ce modèle sera utilisé quand cet agent est actif (remplace le modèle de session).',
                  })}
                </p>
              </div>
            )}

            {activeAgentType && configFields.length > 0 && (
              <div className="rounded border border-border bg-bg-tertiary/40 p-3 space-y-3">
                <p className="text-[10px] text-text-muted">
                  {t({
                    en: 'This agent type is backed by the plugin engine: it answers the question below instead of generating prose.',
                    fr: 'Ce type d’agent est propulsé par le moteur du plugin : il répond à la question ci-dessous au lieu de générer du texte.',
                  })}
                </p>
                <AgentConfigFields
                  fields={configFields}
                  values={formConfig}
                  isReadOnly={isReadOnly}
                  onChange={onConfigChange}
                />
              </div>
            )}

            {!engineOnly && (
              <div className="flex flex-col">
                <label className="block text-xs text-text-secondary mb-1">{t({ en: 'Prompt', fr: 'Invite' })}</label>
                <textarea
                  ref={promptRef}
                  value={formPrompt}
                  onChange={(e) => !isReadOnly && onPromptChange(e.target.value)}
                  readOnly={isReadOnly}
                  rows={1}
                  placeholder={t({ en: 'Instructions for this agent...', fr: 'Instructions pour cet agent...' })}
                  className={`min-h-80 w-full px-3 py-2 bg-bg-tertiary border border-border rounded text-sm font-mono resize-none overflow-hidden focus:outline-none focus:ring-1 focus:ring-accent-primary ${isReadOnly ? 'opacity-60' : ''}`}
                />
              </div>
            )}
          </div>
        )}

        {currentTab === 'tools' && !engineOnly && (
          <div className="space-y-3">
            <Input
              type="search"
              value={toolSearch}
              onChange={(e) => setToolSearch(e.target.value)}
              placeholder={t({ en: 'Type to search...', fr: 'Tapez pour rechercher...' })}
              aria-label={t({ en: 'Search tools', fr: 'Rechercher des outils' })}
              className="w-full text-sm"
            />
            <div className="flex flex-col">
              {searchedTools.length === 0 ? (
                <div className="text-sm text-text-muted py-8 text-center">
                  {t({ en: 'No tools found.', fr: 'Aucun outil trouvé.' })}
                </div>
              ) : (
                searchedTools.map((tool) => {
                  const autoGranted = Boolean(tool.defaultAgents?.includes(formId))
                  const isSelected = granularTools.has(tool.name) || autoGranted
                  const hasActions = tool.actions.length > 0
                  const selectedActions = granularTools.get(tool.name) || new Set()
                  const description = tool.description || tool.actions.join(' · ')

                  return (
                    <div
                      key={tool.name}
                      className="flex items-start justify-between gap-3 py-2.5 border-b border-border/40 last:border-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <span className="text-sm font-medium text-text-primary font-mono">{tool.name}</span>
                          {autoGranted && (
                            <span className="text-xs text-accent-primary shrink-0">
                              {t({ en: 'auto', fr: 'auto' })}
                            </span>
                          )}
                          {tool.estimatedTokens !== undefined && tool.estimatedTokens > 0 && (
                            <span className="text-xs text-text-muted shrink-0">
                              {t(
                                { en: '{{tokens}} tokens', fr: '{{tokens}} tokens' },
                                { tokens: formatTokens(tool.estimatedTokens) },
                              )}
                            </span>
                          )}
                          {hasActions && !isReadOnly && (
                            <DropdownMenu
                              trigger={
                                <button
                                  type="button"
                                  className="px-1.5 py-0.5 rounded text-[11px] bg-bg-tertiary text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                                >
                                  {selectedActions.size > 0
                                    ? `${selectedActions.size}/${tool.actions.length}`
                                    : t({ en: 'Actions', fr: 'Actions' })}
                                </button>
                              }
                              minWidth="160px"
                              items={[
                                ...tool.actions.map((action) => ({
                                  label: (
                                    <label
                                      className="flex items-center gap-2 cursor-pointer"
                                      htmlFor={`${tool.name}-${action}`}
                                    >
                                      <input
                                        type="checkbox"
                                        id={`${tool.name}-${action}`}
                                        checked={selectedActions.has(action)}
                                        onChange={() => toggleToolAction(tool.name, action)}
                                        disabled={isReadOnly}
                                        className="w-3 h-3 rounded accent-accent-primary"
                                      />
                                      <span>{action}</span>
                                    </label>
                                  ),
                                  closeOnClick: false,
                                })),
                                {
                                  label: isSelected
                                    ? t({ en: 'Deselect all', fr: 'Tout désélectionner' })
                                    : t({ en: 'Select all', fr: 'Tout sélectionner' }),
                                  closeOnClick: false,
                                  onClick: () => {
                                    if (isSelected) {
                                      toggleTool(tool.name)
                                    } else {
                                      const newGranular = new Map(granularTools)
                                      newGranular.set(tool.name, new Set(tool.actions))
                                      onToolsChange(serializeTools(newGranular))
                                    }
                                  },
                                },
                              ]}
                            />
                          )}
                        </div>
                        {description ? (
                          <div className="text-xs text-text-muted whitespace-pre-wrap break-words mt-0.5">
                            {description}
                          </div>
                        ) : null}
                      </div>
                      <div className="shrink-0 pt-0.5">
                        <Toggle
                          enabled={isSelected}
                          onClick={() => toggleTool(tool.name)}
                          disabled={isReadOnly || autoGranted}
                          label={tool.name}
                        />
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}

        {currentTab === 'mcp' && showMcpTab && (
          <div className="space-y-3">
            <div>
              <p className="text-sm text-text-muted mb-3">
                {t({ en: 'MCP tools from connected MCP servers', fr: 'Outils MCP issus des serveurs MCP connectés' })}
              </p>
              <div className="bg-bg-tertiary border border-border rounded overflow-hidden">
                <div className="flex items-center gap-4 px-3 py-1.5">
                  {(['all', 'none', 'partial'] as const).map((mode) => (
                    <label
                      key={mode}
                      className={`flex items-center gap-1.5 text-xs cursor-pointer ${isReadOnly ? 'pointer-events-none opacity-60' : ''}`}
                    >
                      <input
                        type="radio"
                        name="mcp-mode"
                        checked={mcpMode === mode}
                        onChange={() => setMcpMode(mode)}
                        disabled={isReadOnly}
                        className="w-3 h-3 accent-accent-primary"
                      />
                      <span className={mcpMode === mode ? 'text-text-primary font-medium' : 'text-text-muted'}>
                        {mode === 'all'
                          ? t({ en: 'All', fr: 'Tous' })
                          : mode === 'none'
                            ? t({ en: 'None', fr: 'Aucun' })
                            : t({ en: 'Partial', fr: 'Partiel' })}
                        {mode === 'partial' && allMcpToolNames.size > 0 && (
                          <span className="ml-1 text-text-muted font-normal">
                            ({[...granularTools.keys()].filter((k) => allMcpToolNames.has(k)).length}/
                            {allMcpToolNames.size})
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
                {mcpMode === 'partial' && (
                  <McpPartialServers
                    servers={mcpServers}
                    granularTools={granularTools}
                    isReadOnly={isReadOnly}
                    onSetToolsEnabled={setToolsEnabled}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {currentTab === 'skills' && !engineOnly && (
          <div>
            <label className="block text-xs text-text-secondary mb-1">
              {t({ en: 'Skills loaded in every conversation', fr: 'Compétences chargées à chaque conversation' })}
            </label>
            <AutoSkillsList
              skills={availableSkills ?? []}
              selected={formSkills}
              onChange={(skillIds) => onSkillsChange?.(skillIds)}
              disabled={isReadOnly}
            />
          </div>
        )}
      </ScrollArea>
    </div>
  )
}
