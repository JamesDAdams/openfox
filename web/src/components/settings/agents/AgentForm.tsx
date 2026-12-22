import { ScrollArea } from '../../shared/ScrollArea'
import { useState, useRef, useEffect } from 'react'
import { FormField, ErrorBanner } from '../CRUDModal'
import { DropdownMenu } from '../../shared/DropdownMenu'
import { ModelPicker } from '../../shared/ModelPicker'
import { Toggle } from '../../shared/Toggle'
import { SettingsTabs, type SettingsTabItem } from '../SettingsTabs'
import { AgentConfigFields } from './AgentConfigFields'
import { AutoSkillsList } from '../AutoSkillsList'
import { parseAllowedTools, serializeTools } from './tools'
import type { Provider } from '../../../stores/config'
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
  availableTools: { name: string; actions: string[]; topLevelOnly?: boolean; isMcp?: boolean; mcpServer?: string }[]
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

interface McpToolEntry {
  name: string
  actions: string[]
  topLevelOnly?: boolean
  isMcp?: boolean
  mcpServer?: string
}

type AgentFormTab = 'general' | 'mcp' | 'skills'

/** One MCP server with its tools, shown like the server cards of the global Tools settings. */
function McpServerGroup({
  serverName,
  tools,
  granularTools,
  isReadOnly,
  forceExpanded,
  onSetToolsEnabled,
}: {
  serverName: string
  tools: McpToolEntry[]
  granularTools: Map<string, Set<string>>
  isReadOnly: boolean
  forceExpanded: boolean
  onSetToolsEnabled: (toolNames: string[], enabled: boolean) => void
}) {
  const t = useT()
  const [expanded, setExpanded] = useState(false)
  const allEnabled = tools.every((tool) => granularTools.has(tool.name))
  const isOpen = expanded || forceExpanded

  return (
    <div className="rounded border border-border bg-bg-tertiary overflow-hidden">
      <div className="flex items-center justify-between p-3 hover:bg-bg-primary/50 transition-colors">
        <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setExpanded((v) => !v)}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-medium text-text-primary">{serverName}</span>
            <span className="text-xs text-text-muted">
              {t({ en: '({{count}} tools)', fr: '({{count}} outils)' }, { count: tools.length })}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Toggle
            enabled={allEnabled}
            disabled={isReadOnly}
            onClick={() =>
              onSetToolsEnabled(
                tools.map((tool) => tool.name),
                !allEnabled,
              )
            }
            label={serverName}
          />
          <span className="text-xs text-text-muted">{isOpen ? '▲' : '▼'}</span>
        </div>
      </div>
      {isOpen && (
        <div className="border-t border-border px-3 py-2 space-y-1">
          {tools.map((tool) => {
            const isSelected = granularTools.has(tool.name)
            return (
              <div key={tool.name} className="flex items-center justify-between py-1">
                <span className="text-xs text-text-primary font-mono">{tool.name}</span>
                <Toggle
                  enabled={isSelected}
                  disabled={isReadOnly}
                  onClick={() => onSetToolsEnabled([tool.name], !isSelected)}
                  label={tool.name}
                />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Searchable list of MCP servers shown when the MCP mode is "partial". */
function McpPartialServers({
  groups,
  granularTools,
  isReadOnly,
  onSetToolsEnabled,
}: {
  groups: [string, McpToolEntry[]][]
  granularTools: Map<string, Set<string>>
  isReadOnly: boolean
  onSetToolsEnabled: (toolNames: string[], enabled: boolean) => void
}) {
  const t = useT()
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()

  const visibleGroups = groups
    .map(
      ([serverName, tools]) =>
        [serverName, query ? tools.filter((tool) => tool.name.toLowerCase().includes(query)) : tools] as const,
    )
    .filter(([, tools]) => tools.length > 0)

  return (
    <div className="space-y-2 p-3">
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t({ en: 'Search MCP tools...', fr: 'Rechercher des outils MCP...' })}
        className="w-full px-2 py-1 text-xs bg-bg-primary border border-border rounded font-mono focus:outline-none focus:ring-1 focus:ring-accent-primary"
      />
      {visibleGroups.map(([serverName, tools]) => (
        <McpServerGroup
          key={serverName}
          serverName={serverName}
          tools={[...tools]}
          granularTools={granularTools}
          isReadOnly={isReadOnly}
          forceExpanded={query.length > 0}
          onSetToolsEnabled={onSetToolsEnabled}
        />
      ))}
      {visibleGroups.length === 0 && (
        <div className="px-1 py-2 text-xs text-text-muted">
          {t(
            groups.length === 0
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

  const mcpGroups: Map<string, McpToolEntry[]> = new Map()
  for (const tool of mcpTools) {
    const server = tool.mcpServer ?? tool.name
    const group = mcpGroups.get(server) ?? []
    group.push(tool)
    mcpGroups.set(server, group)
  }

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
  const tabs: SettingsTabItem<AgentFormTab>[] = [
    { id: 'general', label: t({ en: 'General', fr: 'Général' }) },
    ...(showMcpTab ? [{ id: 'mcp' as const, label: 'MCP' }] : []),
    { id: 'skills', label: t({ en: 'Skills', fr: 'Compétences' }) },
  ]
  const currentTab: AgentFormTab = tabs.some((tab) => tab.id === activeTab) ? activeTab : 'general'

  return (
    <div className="flex flex-col h-full">
      {formError && <ErrorBanner message={formError} />}

      {!engineOnly && (
        <SettingsTabs
          tabs={tabs}
          active={currentTab}
          onChange={setActiveTab}
          className="flex border-b border-border mb-3 flex-shrink-0"
        />
      )}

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
            <div>
              <label className="block text-xs text-text-secondary mb-1">{t({ en: 'Tools', fr: 'Outils' })}</label>
              <ScrollArea className="flex flex-wrap gap-1.5 p-2 bg-bg-tertiary border border-border rounded max-h-32">
                {filteredTools.map((tool) => {
                  const isSelected = granularTools.has(tool.name)
                  const hasActions = tool.actions.length > 0
                  const selectedActions = granularTools.get(tool.name) || new Set()

                  if (!hasActions) {
                    return (
                      <button
                        key={tool.name}
                        onClick={() => !isReadOnly && toggleTool(tool.name)}
                        className={`px-1.5 py-0.5 rounded text-xs font-mono transition-colors flex items-center gap-1 ${
                          isSelected
                            ? 'bg-accent-primary/25 text-accent-primary'
                            : 'bg-bg-primary text-text-muted hover:text-text-secondary'
                        } ${isReadOnly ? 'pointer-events-none' : 'cursor-pointer'}`}
                      >
                        <span>{tool.name}</span>
                      </button>
                    )
                  }

                  if (isReadOnly) {
                    return (
                      <button
                        key={tool.name}
                        className="px-1.5 py-0.5 rounded text-xs font-mono flex items-center gap-1 bg-bg-primary text-text-muted pointer-events-none opacity-60"
                      >
                        <span>{tool.name}</span>
                        <span className="text-[10px]">*</span>
                      </button>
                    )
                  }

                  return (
                    <DropdownMenu
                      key={tool.name}
                      trigger={
                        <button
                          className={`px-1.5 py-0.5 rounded text-xs font-mono transition-colors flex items-center gap-1 ${
                            isSelected
                              ? 'bg-accent-primary/25 text-accent-primary'
                              : 'bg-bg-primary text-text-muted hover:text-text-secondary'
                          } cursor-pointer`}
                        >
                          <span>{tool.name}</span>
                          {selectedActions.size > 0 && <span className="text-[10px]">*</span>}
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
                  )
                })}
              </ScrollArea>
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
                  groups={[...mcpGroups.entries()]}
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
    </div>
  )
}
