import { useState, useEffect, useCallback } from 'react'
import type { Project, DangerLevel } from '@shared/types.js'
import { Modal } from '../shared/SelfContainedModal'
import { Button } from '../shared/Button'
import { ModalCrumbTitle } from '../shared/ModalCrumbTitle'
import { ScrollArea } from '../shared/ScrollArea'
import { McpServerCard } from './McpServerCard'
import type { McpServerInfo } from '../../lib/resources'
import {
  McpServerFormFields,
  McpFormActions,
  DEFAULT_MCP_FORM_DATA,
  buildMcpTransportBody,
  recordToKeyValues,
  settingsToKeyValues,
  type McpFormData,
} from './tabs/ToolsTab'
import { ApmSection } from './ApmSection'
import { SettingsTabs, type SettingsTabItem } from './SettingsTabs'
import { PluginSettingsTabContent } from './PluginSettingsTabContent'
import { ModalFooter } from '../shared/ModalFooter'
import { useProjectStore } from '../../stores/project'
import { useResource } from '../../hooks/useResource'
import {
  agentsResource,
  projectMcpServersResource,
  skillsResource,
  selectActiveSkills,
  workspaceConfigResource,
  saveWorkspaceConfig,
  setApmMcpConfig,
  type WorkspaceConfigResponse,
} from '../../lib/resources'
import { AutoSkillsList } from './AutoSkillsList'
import { mcpStatusColor, mcpStatusDot } from '../../lib/mcp-utils'
import { wsClient } from '../../lib/ws'
import { authFetch } from '../../lib/api'
import { formatRootDir, getRootDirBlockReason, suggestRootDirChild } from '@shared/workspace.js'
import { dedupById } from '../../lib/modal-utils'
import { useT } from '../../hooks/useT'
import { usePlugins } from '../../hooks/usePlugins'
import { useLocalizedString } from '../../hooks/useLocalizedString'
import { PluginSettingsForm } from '../plugins/PluginSettingsForm'
import { WhitelistSettingsForm } from './WhitelistSettingsForm'
import { CORE_PLUGIN_ID } from '@shared/danger-levels.js'
import { PluginZone } from '../plugins/PluginZone'

interface ProjectSettingsModalProps {
  isOpen: boolean
  onClose: () => void
  project: Project
}

type CoreProjectTab = 'general' | 'skills' | 'workspace' | 'mcp' | 'apm'
type ProjectTab = CoreProjectTab | `plugin:${string}:${string}`

export function ProjectSettingsModal({ isOpen, onClose, project }: ProjectSettingsModalProps) {
  const t = useT()
  const [activeTab, setActiveTab] = useState<ProjectTab>('general')
  const loc = useLocalizedString()
  const { contributions } = usePlugins()
  const pluginDangerLevels = contributions.dangerLevels ?? []
  const updateProject = useProjectStore((state) => state.updateProject)
  const { data: wsConfig, loading: wsLoading } = useResource(workspaceConfigResource, project.workdir)
  const { data } = useResource(agentsResource, project.workdir)
  const { data: skillsData } = useResource(skillsResource, project.workdir)
  const availableSkills = selectActiveSkills(skillsData)
  const defaultAgents = data?.defaults ?? []
  const userAgents = data?.userItems ?? []
  const projectAgents = data?.projectItems ?? []
  const topLevelByScope = {
    builtin: defaultAgents.filter((a) => !a.subagent),
    user: userAgents.filter((a) => !a.subagent),
    project: projectAgents.filter((a) => !a.subagent),
  }
  const topLevelAgents = dedupById(dedupById(topLevelByScope.builtin, topLevelByScope.user), topLevelByScope.project)
  const scopeOrder = [
    { label: 'Project', agents: topLevelByScope.project },
    { label: 'User', agents: topLevelByScope.user },
    { label: 'Built-in', agents: topLevelByScope.builtin },
  ]
  const groupedAgents = scopeOrder.map((scope) => ({
    label: scope.label,
    agents: scope.agents.filter(
      (agent) =>
        !scopeOrder
          .slice(0, scopeOrder.indexOf(scope))
          .some((higher) => higher.agents.some((candidate) => candidate.id === agent.id)),
    ),
  }))

  const handleClose = () => {
    try {
      wsClient.send('context.checkDynamic', {})
    } catch {
      // WS might not be connected
    }
    onClose()
  }

  const [customInstructions, setCustomInstructions] = useState(project.customInstructions ?? '')
  const [dangerLevel, setDangerLevel] = useState<DangerLevel | ''>(project.dangerLevel ?? '')
  const [defaultAgent, setDefaultAgent] = useState(project.defaultAgent ?? '')
  const [instructionsDirty, setInstructionsDirty] = useState(false)
  const [dangerLevelDirty, setDangerLevelDirty] = useState(false)
  const [defaultAgentDirty, setDefaultAgentDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const currentAgentMissing = defaultAgent !== '' && !topLevelAgents.some((a) => a.id === defaultAgent)

  const [setupCmd, setSetupCmd] = useState('')
  const [setupDirty, setSetupDirty] = useState(false)
  const [rootDir, setRootDir] = useState('')
  const [rootDirDirty, setRootDirDirty] = useState(false)

  const [pendingRootDir, setPendingRootDir] = useState('')
  const [showCreateDirModal, setShowCreateDirModal] = useState(false)
  const [showMigrationWarning, setShowMigrationWarning] = useState(false)
  const [pendingWorkspaces, setPendingWorkspaces] = useState<{ name: string }[]>([])
  const [resolvedPath, setResolvedPath] = useState('')

  const [mcpOverrides, setMcpOverrides] = useState<Record<string, { disabled?: boolean; disabledTools?: string[] }>>({})
  const [mcpDirty, setMcpDirty] = useState(false)
  const [autoSkills, setAutoSkills] = useState<string[]>(project.autoSkills ?? [])
  const [autoSkillsDirty, setAutoSkillsDirty] = useState(false)
  const [expandedServers, setExpandedServers] = useState<Set<string>>(new Set())
  const [editingApmServer, setEditingApmServer] = useState<McpServerInfo | null>(null)
  const [apmForm, setApmForm] = useState<McpFormData>(DEFAULT_MCP_FORM_DATA)
  const [apmSaveError, setApmSaveError] = useState<string | null>(null)
  const [showAddUserServer, setShowAddUserServer] = useState(false)
  const [editingUserServer, setEditingUserServer] = useState<string | null>(null)
  const [userForm, setUserForm] = useState<McpFormData>(DEFAULT_MCP_FORM_DATA)
  const [userSaveError, setUserSaveError] = useState<string | null>(null)
  const [userSaving, setUserSaving] = useState(false)

  const isDirty =
    instructionsDirty ||
    dangerLevelDirty ||
    defaultAgentDirty ||
    setupDirty ||
    rootDirDirty ||
    mcpDirty ||
    autoSkillsDirty

  useEffect(() => {
    if (isOpen) setActiveTab('general')
  }, [isOpen])

  useEffect(() => {
    if (isOpen) {
      setCustomInstructions(project.customInstructions ?? '')
      setDangerLevel(project.dangerLevel ?? '')
      setDefaultAgent(project.defaultAgent ?? '')
      setInstructionsDirty(false)
      setDangerLevelDirty(false)
      setDefaultAgentDirty(false)
      setSetupDirty(false)
      setRootDirDirty(false)
      setMcpDirty(false)
      setAutoSkills(project.autoSkills ?? [])
      setAutoSkillsDirty(false)
      setExpandedServers(new Set())
    }
  }, [isOpen, project])

  useEffect(() => {
    if (wsConfig?.setup && wsConfig.setup.length > 0) {
      setSetupCmd(wsConfig.setup.join(' && '))
    } else {
      setSetupCmd('')
    }
    setRootDir(wsConfig?.rootDir ?? '')
    setMcpOverrides(wsConfig?.mcpOverrides ?? {})
  }, [wsConfig])

  const { data: rawMcpServers, refresh: refreshMcpServers } = useResource(projectMcpServersResource, project.workdir)
  const mcpServers = Array.isArray(rawMcpServers) ? rawMcpServers : []
  const globalMcpServers = mcpServers.filter((server) => !server.projectWorkdir)
  const projectScopedMcpServers = mcpServers.filter((server) => server.projectWorkdir === project.workdir)
  const projectApmMcpServers = projectScopedMcpServers.filter((server) => server.source === 'apm')
  const projectUserMcpServers = projectScopedMcpServers.filter((server) => server.source !== 'apm')

  const getServerOverride = (name: string) => mcpOverrides[name] ?? {}
  const isServerDisabled = (name: string) => {
    const override = getServerOverride(name)
    if (override.disabled !== undefined) return override.disabled
    const server = mcpServers.find((s) => s.name === name)
    return !!server?.config?.disabled
  }
  const isToolDisabled = (serverName: string, toolName: string) => {
    const override = getServerOverride(serverName)
    return override.disabledTools?.includes(toolName) ?? false
  }
  const toggleServer = (name: string) => {
    setMcpOverrides((prev) => ({
      ...prev,
      [name]: { ...prev[name], disabled: !isServerDisabled(name) },
    }))
    setMcpDirty(true)
  }
  const toggleTool = (serverName: string, toolName: string) => {
    setMcpOverrides((prev) => {
      const override = prev[serverName] ?? {}
      const currentDisabled = override.disabledTools ?? []
      const newDisabled = currentDisabled.includes(toolName)
        ? currentDisabled.filter((t) => t !== toolName)
        : [...currentDisabled, toolName]
      return {
        ...prev,
        [serverName]: { ...override, disabledTools: newDisabled.length > 0 ? newDisabled : undefined },
      }
    })
    setMcpDirty(true)
  }
  const toggleExpand = (name: string) => {
    setExpandedServers((prev) => {
      if (prev.has(name)) {
        const n = new Set(prev)
        n.delete(name)
        return n
      }
      const n = new Set(prev)
      n.add(name)
      return n
    })
  }

  const handleEditApmServer = (server: McpServerInfo) => {
    setApmForm({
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
    })
    setApmSaveError(null)
    setEditingApmServer(server)
  }

  const handleSaveApmServer = async () => {
    if (!editingApmServer) return
    setApmSaveError(null)
    try {
      const body = buildMcpTransportBody(apmForm, false)
      const result = await setApmMcpConfig('project', editingApmServer.name, body, project.workdir)
      if (!result.ok) {
        setApmSaveError(result.error ?? t({ en: 'Failed to save server', fr: 'Échec de l’enregistrement du serveur' }))
        return
      }
      setEditingApmServer(null)
    } catch (err) {
      setApmSaveError(err instanceof Error ? err.message : String(err))
    }
  }

  const validateProjectMcpForm = (form: McpFormData): string | null => {
    if (form.transport === 'stdio' && !form.command.trim()) {
      return t({ en: 'Command is required for stdio transport', fr: 'La commande est requise pour le transport stdio' })
    }
    if (form.transport === 'http' && !form.url.trim()) {
      return t({ en: 'URL is required for HTTP transport', fr: 'L’URL est requise pour le transport HTTP' })
    }
    return null
  }

  const handleAddProjectMcpServer = async () => {
    setUserSaveError(null)
    if (!userForm.name.trim()) {
      setUserSaveError(t({ en: 'Name is required', fr: 'Le nom est requis' }))
      return
    }
    const validationError = validateProjectMcpForm(userForm)
    if (validationError) {
      setUserSaveError(validationError)
      return
    }
    setUserSaving(true)
    try {
      const body = { ...buildMcpTransportBody(userForm, true), workdir: project.workdir }
      const res = await authFetch('/api/mcp/servers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(
          (data as { error?: string }).error ?? t({ en: 'Failed to add server', fr: 'Échec de l’ajout du serveur' }),
        )
      }
      setShowAddUserServer(false)
      setUserForm(DEFAULT_MCP_FORM_DATA)
      await refreshMcpServers()
    } catch (err) {
      setUserSaveError(err instanceof Error ? err.message : String(err))
    } finally {
      setUserSaving(false)
    }
  }

  const handleEditProjectMcpServer = (server: McpServerInfo) => {
    setUserForm({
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
    })
    setUserSaveError(null)
    setEditingUserServer(server.name)
  }

  const handleUpdateProjectMcpServer = async () => {
    if (!editingUserServer) return
    setUserSaveError(null)
    const validationError = validateProjectMcpForm(userForm)
    if (validationError) {
      setUserSaveError(validationError)
      return
    }
    setUserSaving(true)
    try {
      const body = { ...buildMcpTransportBody(userForm, false), workdir: project.workdir }
      const res = await authFetch(`/api/mcp/servers/${encodeURIComponent(editingUserServer)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(
          (data as { error?: string }).error ??
            t({ en: 'Failed to update server', fr: 'Échec de la mise à jour du serveur' }),
        )
      }
      setEditingUserServer(null)
      setUserForm(DEFAULT_MCP_FORM_DATA)
      await refreshMcpServers()
    } catch (err) {
      setUserSaveError(err instanceof Error ? err.message : String(err))
    } finally {
      setUserSaving(false)
    }
  }

  const handleRemoveProjectMcpServer = async (name: string) => {
    setUserSaveError(null)
    try {
      const res = await authFetch(
        `/api/mcp/servers/${encodeURIComponent(name)}?workdir=${encodeURIComponent(project.workdir)}`,
        { method: 'DELETE' },
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(
          (data as { error?: string }).error ??
            t({ en: 'Failed to remove server', fr: 'Échec de la suppression du serveur' }),
        )
      }
      await refreshMcpServers()
    } catch (err) {
      setUserSaveError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleInstructionsChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setCustomInstructions(e.target.value)
    setInstructionsDirty(true)
  }

  const handleDangerLevelChange = (value: DangerLevel | '') => {
    setDangerLevel(value)
    setDangerLevelDirty(true)
  }

  const handleSetupCmdChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSetupCmd(e.target.value)
    setSetupDirty(true)
  }

  const handleRootDirChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRootDir(e.target.value)
    setRootDirDirty(true)
  }

  const persistSettings = useCallback(async () => {
    const dangerLevelValue = dangerLevel === '' ? null : dangerLevel
    const projectUpdates: {
      customInstructions: string | null
      dangerLevel: DangerLevel | null
      defaultAgent?: string | null
      autoSkills?: string[] | null
    } = {
      customInstructions: customInstructions || null,
      dangerLevel: dangerLevelValue,
    }
    if (defaultAgentDirty) {
      projectUpdates.defaultAgent = defaultAgent === '' ? null : defaultAgent
    }
    if (autoSkillsDirty) {
      projectUpdates.autoSkills = autoSkills.length > 0 ? autoSkills : null
    }
    await updateProject(project.id, projectUpdates)
    if (setupDirty || rootDirDirty || mcpDirty) {
      const setup = setupCmd.trim()
        ? setupCmd
            .split('&&')
            .map((s) => s.trim())
            .filter(Boolean)
        : []
      const wsConfigPayload: WorkspaceConfigResponse = {}
      if (setupDirty) wsConfigPayload.setup = setup
      if (rootDirDirty) wsConfigPayload.rootDir = rootDir.trim()
      if (mcpDirty) wsConfigPayload.mcpOverrides = mcpOverrides
      await saveWorkspaceConfig(project.workdir, wsConfigPayload)
    }
    setInstructionsDirty(false)
    setDangerLevelDirty(false)
    setDefaultAgentDirty(false)
    setSetupDirty(false)
    setRootDirDirty(false)
    setMcpDirty(false)
    setAutoSkillsDirty(false)
    handleClose()
  }, [
    project.id,
    dangerLevel,
    customInstructions,
    defaultAgent,
    defaultAgentDirty,
    setupCmd,
    rootDir,
    mcpOverrides,
    setupDirty,
    rootDirDirty,
    mcpDirty,
    autoSkills,
    autoSkillsDirty,
    updateProject,
    project.workdir,
    handleClose,
  ])

  const saveSettings = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await persistSettings()
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : t({ en: 'Failed to save settings', fr: 'Échec de l’enregistrement des paramètres' }),
      )
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async () => {
    const trimmedRootDir = rootDir.trim()
    const prevRootDir = wsConfig?.rootDir ?? ''

    if (trimmedRootDir) {
      const blockReason = getRootDirBlockReason(trimmedRootDir)
      if (blockReason === 'exact') {
        const displayPath = formatRootDir(trimmedRootDir)
        setSaveError(
          t(
            {
              en: 'Cannot use "{{path}}" directly as workspace root. Use a subdirectory like "{{suggestion}}" instead.',
              fr: 'Impossible d’utiliser « {{path}} » directement comme racine du workspace. Utilisez plutôt un sous-dossier comme « {{suggestion}} ».',
            },
            { path: displayPath, suggestion: suggestRootDirChild(trimmedRootDir, project.name) },
          ),
        )
        return
      }
      if (blockReason === 'virtual_fs') {
        setSaveError(
          t(
            {
              en: 'Cannot use paths under "{{path}}" for workspaces.',
              fr: 'Impossible d’utiliser les chemins sous « {{path}} » pour les workspaces.',
            },
            { path: trimmedRootDir },
          ),
        )
        return
      }
    }

    if (!rootDirDirty || !trimmedRootDir || trimmedRootDir === prevRootDir) {
      await saveSettings()
      return
    }

    setPendingRootDir(trimmedRootDir)
    setSaving(true)
    setSaveError(null)

    try {
      const res = await authFetch(`/api/workspace/config/validate?workdir=${encodeURIComponent(project.workdir)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rootDir: trimmedRootDir,
          workdir: project.workdir,
          projectName: project.name,
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setSaveError(
          data?.error ??
            t({
              en: 'Failed to validate workspace root directory',
              fr: 'Échec de la validation du dossier racine du workspace',
            }),
        )
        return
      }

      const data = await res.json()

      if (!data.exists) {
        setResolvedPath(data.resolvedPath)
        setShowCreateDirModal(true)
        return
      }

      if (data.workspaces && data.workspaces.length > 0) {
        setPendingWorkspaces(data.workspaces)
        setShowMigrationWarning(true)
        return
      }

      setSaveError(null)
      await persistSettings()
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : t({ en: 'Failed to validate settings', fr: 'Échec de la validation des paramètres' }),
      )
    } finally {
      setSaving(false)
    }
  }

  const handleCreateDirectory = async () => {
    setShowCreateDirModal(false)
    setSaving(true)
    try {
      const res = await authFetch(`/api/workspace/config/validate?workdir=${encodeURIComponent(project.workdir)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rootDir: pendingRootDir,
          workdir: project.workdir,
          projectName: project.name,
          createIfMissing: true,
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setSaveError(data?.error ?? t({ en: 'Failed to create directory', fr: 'Échec de la création du dossier' }))
        setSaving(false)
        return
      }

      const data = await res.json()

      if (data.workspaces && data.workspaces.length > 0) {
        setPendingWorkspaces(data.workspaces)
        setShowMigrationWarning(true)
        setSaving(false)
        return
      }

      await persistSettings()
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : t({ en: 'Failed to create directory', fr: 'Échec de la création du dossier' }),
      )
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmMigration = async () => {
    setShowMigrationWarning(false)
    await saveSettings()
  }

  const handleCancel = () => {
    setShowCreateDirModal(false)
    setShowMigrationWarning(false)
    setCustomInstructions(project.customInstructions ?? '')
    setDangerLevel(project.dangerLevel ?? '')
    setDefaultAgent(project.defaultAgent ?? '')
    setInstructionsDirty(false)
    setDangerLevelDirty(false)
    setDefaultAgentDirty(false)
    setSetupDirty(false)
    setRootDirDirty(false)
    setAutoSkills(project.autoSkills ?? [])
    setAutoSkillsDirty(false)
    handleClose()
  }

  const projectPluginTabs = [...(contributions.settingsTabs ?? [])]
    .filter((tab) => tab.scope === 'project')
    .sort((a, b) => (a.order ?? 50) - (b.order ?? 50))
  const activeProjectPluginTab = projectPluginTabs.find((tab) => `plugin:${tab.pluginId}:${tab.id}` === activeTab)

  const tabs: SettingsTabItem<ProjectTab>[] = [
    { id: 'general', label: t({ en: 'General', fr: 'Général' }) },
    { id: 'skills', label: t({ en: 'Skills', fr: 'Compétences' }) },
    { id: 'workspace', label: t({ en: 'Workspace', fr: 'Workspace' }) },
    { id: 'mcp', label: t({ en: 'MCP Servers', fr: 'Serveurs MCP' }) },
    { id: 'apm', label: t({ en: 'APM', fr: 'APM' }) },
    ...projectPluginTabs.map((tab) => ({
      id: `plugin:${tab.pluginId}:${tab.id}` as ProjectTab,
      label: loc(tab.label),
    })),
  ]

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleCancel}
      title={<ModalCrumbTitle projectName={project.name}>{t({ en: 'Settings', fr: 'Paramètres' })}</ModalCrumbTitle>}
      size="xl"
      scrollable={false}
      footer={
        <ModalFooter onCancel={handleCancel} onSave={handleSave} saving={saving} saveDisabled={!isDirty || saving} />
      }
    >
      <div className="flex flex-col h-full min-h-0 -m-4">
        <SettingsTabs tabs={tabs} active={activeTab} onChange={setActiveTab} />
        <ScrollArea className="flex-1 min-h-0 px-4 pb-4">
          {activeTab === 'general' && (
            <div className="flex flex-col gap-5 -mt-1">
              <div>
                <label className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0">
                  {t({ en: 'Default Danger Level', fr: 'Niveau de danger par défaut' })}
                </label>
                <p className="text-sm text-text-muted mb-3">
                  {t({
                    en: 'Default danger level for new sessions in this project. Existing sessions are not affected.',
                    fr: 'Niveau de danger par défaut pour les nouvelles sessions de ce projet. Les sessions existantes ne sont pas affectées.',
                  })}
                </p>
                <div className="flex items-center gap-1 px-1.5 py-1 rounded bg-bg-tertiary/50 w-fit flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleDangerLevelChange('')}
                    className={`px-3 py-1 text-sm font-medium rounded transition-colors ${
                      dangerLevel === ''
                        ? 'bg-bg-tertiary text-text-primary border border-border'
                        : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
                    }`}
                    title={t({ en: 'Use global default (Normal)', fr: 'Utiliser le défaut global (Normal)' })}
                  >
                    {t({ en: 'Default', fr: 'Défaut' })}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDangerLevelChange('normal')}
                    className={`px-3 py-1 text-sm font-medium rounded transition-colors ${
                      dangerLevel === 'normal'
                        ? 'bg-accent-success/20 text-accent-success border border-accent-success/30'
                        : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
                    }`}
                    title={t({
                      en: 'Normal mode - requires path confirmation',
                      fr: 'Mode normal - nécessite une confirmation du chemin',
                    })}
                  >
                    {t({ en: 'Normal', fr: 'Normal' })}
                  </button>
                  {pluginDangerLevels.map((dl) => (
                    <button
                      key={dl.id}
                      type="button"
                      onClick={() => handleDangerLevelChange(dl.id)}
                      className={`px-3 py-1 text-sm font-medium rounded transition-colors ${
                        dangerLevel === dl.id
                          ? 'bg-accent-primary/20 text-accent-primary border border-accent-primary/30'
                          : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
                      }`}
                      title={dl.description ? loc(dl.description) : undefined}
                    >
                      {loc(dl.label)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleDangerLevelChange('dangerous')}
                    className={`px-3 py-1 text-sm font-medium rounded transition-colors ${
                      dangerLevel === 'dangerous'
                        ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                        : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
                    }`}
                    title={t({
                      en: 'Dangerous mode - bypasses all confirmations',
                      fr: 'Mode dangereux - contourne toutes les confirmations',
                    })}
                  >
                    {t({ en: 'Dangerous', fr: 'Dangereux' })}
                  </button>
                </div>
                <p className="text-xs text-text-muted mt-2">
                  {dangerLevel === ''
                    ? t({
                        en: 'Follows the global default danger level (Normal).',
                        fr: 'Suit le niveau de danger global par défaut (Normal).',
                      })
                    : dangerLevel === 'normal'
                      ? t({
                          en: 'Normal mode — access to files outside the project or sensitive files requires user confirmation.',
                          fr: 'Mode normal — l’accès aux fichiers hors du projet ou sensibles nécessite une confirmation.',
                        })
                      : dangerLevel === 'dangerous'
                        ? t({
                            en: 'Dangerous mode — bypasses all path confirmations and auto-approves all file access.',
                            fr: 'Mode dangereux — contourne toutes les confirmations de chemin et approuve automatiquement l’accès.',
                          })
                        : (() => {
                            const activeDl = pluginDangerLevels.find((d) => d.id === dangerLevel)
                            return activeDl?.description ? loc(activeDl.description) : null
                          })()}
                </p>
                {(() => {
                  const activeDl = pluginDangerLevels.find((d) => d.id === dangerLevel)
                  if (!activeDl) return null
                  if (activeDl.pluginId === CORE_PLUGIN_ID) {
                    return (
                      <div className="mt-3 p-3 bg-bg-secondary border border-border rounded-lg">
                        <WhitelistSettingsForm projectId={project.id} dangerLevel={dangerLevel} />
                      </div>
                    )
                  }
                  return (
                    <div className="mt-3 p-3 bg-bg-secondary border border-border rounded-lg">
                      <PluginSettingsForm
                        pluginId={activeDl.pluginId}
                        scope="project"
                        projectId={project.id}
                        dangerLevel={dangerLevel}
                        hideScopeSelector
                      />
                    </div>
                  )
                })()}
              </div>

              {/* Project Plugin Zone */}
              <PluginZone
                id="project.settings"
                context={{
                  projectId: project.id,
                  workdir: project.workdir,
                  projectName: project.name,
                }}
              />

              <div>
                <label
                  htmlFor="project-default-agent"
                  className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0"
                >
                  {t({ en: 'Default Agent', fr: 'Agent par défaut' })}
                </label>
                <p className="text-sm text-text-muted mb-3">
                  {t({
                    en: 'Default agent for new sessions in this project. Choose "Use system default" to follow the global default agent. Existing sessions are not affected.',
                    fr: 'Agent par défaut pour les nouvelles sessions de ce projet. Choisissez « Utiliser le défaut système » pour suivre l’agent global par défaut. Les sessions existantes ne sont pas affectées.',
                  })}
                </p>
                <select
                  id="project-default-agent"
                  value={defaultAgent}
                  onChange={(e) => {
                    setDefaultAgent(e.target.value)
                    setDefaultAgentDirty(true)
                  }}
                  className="w-full px-3 py-2 text-sm bg-bg-primary border border-border rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary"
                  disabled={saving}
                >
                  <option value="">{t({ en: 'Use system default', fr: 'Utiliser le défaut système' })}</option>
                  {currentAgentMissing && (
                    <option value={defaultAgent}>
                      {defaultAgent} {t({ en: '(missing agent)', fr: '(agent manquant)' })}
                    </option>
                  )}
                  {groupedAgents.map(
                    ({ label, agents }) =>
                      agents.length > 0 && (
                        <optgroup key={label} label={label}>
                          {agents.map((agent) => (
                            <option key={agent.id} value={agent.id}>
                              {agent.name}
                            </option>
                          ))}
                        </optgroup>
                      ),
                  )}
                </select>
                {currentAgentMissing && (
                  <p className="text-xs text-red-400 mt-1">
                    {t(
                      {
                        en: 'The stored default agent "{{agent}}" no longer exists. Pick another agent to restore a valid default.',
                        fr: 'L’agent par défaut enregistré « {{agent}} » n’existe plus. Choisissez un autre agent pour restaurer un défaut valide.',
                      },
                      { agent: defaultAgent },
                    )}
                  </p>
                )}
                {topLevelAgents.length === 0 && (
                  <p className="text-xs text-text-muted mt-1">
                    {t({
                      en: 'No agents available. Create one in the Agents modal.',
                      fr: 'Aucun agent disponible. Créez-en un dans la fenêtre Agents.',
                    })}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0">
                  {t({ en: 'Project Path', fr: 'Chemin du projet' })}
                </label>
                <p className="text-sm text-text-muted font-mono">{project.workdir}</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0">
                  {t({ en: 'Project Instructions', fr: 'Instructions du projet' })}
                </label>
                <p className="text-sm text-text-muted mb-3 flex-shrink-0">
                  {t({
                    en: 'These instructions are injected into prompts when working in this project. They are applied after global instructions but before AGENTS.md files.',
                    fr: 'Ces instructions sont injectées dans les invites lorsque vous travaillez dans ce projet. Elles sont appliquées après les instructions globales mais avant les fichiers AGENTS.md.',
                  })}
                </p>
                <textarea
                  value={customInstructions}
                  onChange={handleInstructionsChange}
                  placeholder={t({
                    en: 'Enter project-specific instructions...',
                    fr: 'Saisissez des instructions spécifiques au projet...',
                  })}
                  className="w-full h-32 px-3 py-2 bg-bg-tertiary border border-border rounded text-sm font-mono resize-none focus:outline-none focus:ring-1 focus:ring-accent-primary"
                  disabled={saving}
                />
              </div>
            </div>
          )}

          {activeTab === 'skills' && (
            <div className="flex flex-col gap-5 -mt-1">
              <div>
                <label className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0">
                  {t({ en: 'Skills loaded in every conversation', fr: 'Compétences chargées à chaque conversation' })}
                </label>
                <p className="text-sm text-text-muted mb-3 flex-shrink-0">
                  {t({
                    en: 'Checked skills are injected in full at the start of every conversation in this project.',
                    fr: 'Les compétences cochées sont injectées en entier au début de chaque conversation de ce projet.',
                  })}
                </p>
                <AutoSkillsList
                  skills={availableSkills}
                  selected={autoSkills}
                  onChange={(skillIds) => {
                    setAutoSkills(skillIds)
                    setAutoSkillsDirty(true)
                  }}
                  disabled={saving}
                  workdir={project.workdir}
                />
              </div>
            </div>
          )}

          {activeTab === 'workspace' && (
            <div className="flex flex-col gap-5 -mt-1">
              <div>
                <label className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0">
                  {t({ en: 'Workspace Setup Command', fr: 'Commande de configuration du workspace' })}
                </label>
                <p className="text-sm text-text-muted mb-3">
                  {t({
                    en: 'Command(s) to run after creating a workspace (shared clone). Use',
                    fr: 'Commande(s) à exécuter après la création d’un workspace (clone partagé). Utilisez',
                  })}{' '}
                  <code className="text-xs bg-bg-tertiary px-1 rounded">&amp;&amp;</code>{' '}
                  {t({
                    en: 'to chain multiple commands. Example:',
                    fr: 'pour enchaîner plusieurs commandes. Exemple :',
                  })}{' '}
                  <code className="text-xs bg-bg-tertiary px-1 rounded">npm install --prefer-offline</code>
                </p>

                {wsLoading && (
                  <div className="text-xs text-text-muted mb-2">
                    {t({ en: 'Loading config…', fr: 'Chargement de la configuration…' })}
                  </div>
                )}

                <input
                  type="text"
                  value={setupCmd}
                  onChange={handleSetupCmdChange}
                  placeholder="npm install --prefer-offline"
                  className="w-full px-3 py-2 bg-bg-tertiary border border-border rounded text-sm font-mono focus:outline-none focus:ring-1 focus:ring-accent-primary"
                  disabled={wsLoading || saving}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0">
                  {t({ en: 'Workspace Root Directory', fr: 'Dossier racine du workspace' })}
                </label>
                <p className="text-sm text-text-muted mb-3">
                  {t({
                    en: 'Override the default workspace location. Leave empty to use the global directory',
                    fr: 'Remplacez l’emplacement par défaut du workspace. Laissez vide pour utiliser le dossier global',
                  })}{' '}
                  <code className="text-xs bg-bg-tertiary px-1 rounded">~/.local/share/openfox/workspaces/</code>.{' '}
                  {t({
                    en: 'Supports absolute paths or paths relative to the project.',
                    fr: 'Accepte les chemins absolus ou relatifs au projet.',
                  })}
                </p>
                <input
                  type="text"
                  value={rootDir}
                  onChange={handleRootDirChange}
                  placeholder="/absolute/or/relative/path"
                  className="w-full px-3 py-2 bg-bg-tertiary border border-border rounded text-sm font-mono focus:outline-none focus:ring-1 focus:ring-accent-primary"
                  disabled={wsLoading || saving}
                />
              </div>
            </div>
          )}

          {activeTab === 'mcp' && (
            <div className="flex flex-col gap-5 -mt-1">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-sm font-medium text-text-primary flex-shrink-0">
                    {t({ en: 'Project MCP Servers', fr: 'Serveurs MCP du projet' })}
                  </label>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setUserForm(DEFAULT_MCP_FORM_DATA)
                      setUserSaveError(null)
                      setShowAddUserServer(true)
                    }}
                  >
                    {t({ en: '+ Add Server', fr: '+ Ajouter un serveur' })}
                  </Button>
                </div>
                <p className="text-sm text-text-muted mb-3">
                  {t({
                    en: 'Add MCP servers manually for this project only. Stored in .openfox/mcp.json and available to conversations in this project.',
                    fr: 'Ajoutez manuellement des serveurs MCP pour ce projet uniquement. Enregistrés dans .openfox/mcp.json et disponibles dans les conversations de ce projet.',
                  })}
                </p>
                {userSaveError && !showAddUserServer && editingUserServer === null && (
                  <div className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded px-3 py-2 mb-2">
                    {userSaveError}
                  </div>
                )}
                {projectUserMcpServers.length === 0 ? (
                  <p className="text-sm text-text-muted">
                    {t({ en: 'No project-specific MCP servers yet.', fr: 'Aucun serveur MCP spécifique au projet.' })}
                  </p>
                ) : (
                  <McpServerList
                    servers={projectUserMcpServers}
                    expandedServers={expandedServers}
                    toggleExpand={toggleExpand}
                    isServerDisabled={isServerDisabled}
                    toggleServer={toggleServer}
                    isToolDisabled={isToolDisabled}
                    toggleTool={toggleTool}
                    onEdit={handleEditProjectMcpServer}
                    onDelete={handleRemoveProjectMcpServer}
                  />
                )}
              </div>

              {globalMcpServers.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0">
                    {t({ en: 'Global MCP Servers', fr: 'Serveurs MCP globaux' })}
                  </label>
                  <p className="text-sm text-text-muted mb-3">
                    {t({
                      en: 'Override MCP server availability for this project. These overrides apply to new conversations in this project and can be further overridden per conversation from the chat MCP selector.',
                      fr: 'Remplacez la disponibilité des serveurs MCP pour ce projet. Ces remplacements s’appliquent aux nouvelles conversations de ce projet et peuvent être redéfinis par conversation depuis le sélecteur MCP du chat.',
                    })}
                  </p>
                  <McpServerList
                    servers={globalMcpServers}
                    expandedServers={expandedServers}
                    toggleExpand={toggleExpand}
                    isServerDisabled={isServerDisabled}
                    toggleServer={toggleServer}
                    isToolDisabled={isToolDisabled}
                    toggleTool={toggleTool}
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0">
                  {t({ en: 'Project MCP Servers (APM)', fr: 'Serveurs MCP du projet (APM)' })}
                </label>
                <p className="text-sm text-text-muted mb-3">
                  {t({
                    en: 'Added by APM packages installed in this project. Manage them from the APM tab.',
                    fr: 'Ajoutés par les paquets APM installés dans ce projet. Gérez-les depuis l’onglet APM.',
                  })}
                </p>
                <McpServerList
                  servers={projectApmMcpServers}
                  expandedServers={expandedServers}
                  toggleExpand={toggleExpand}
                  isServerDisabled={isServerDisabled}
                  toggleServer={toggleServer}
                  isToolDisabled={isToolDisabled}
                  toggleTool={toggleTool}
                  onEdit={handleEditApmServer}
                />
              </div>
            </div>
          )}

          {activeTab === 'apm' && (
            <div className="flex flex-col gap-5 -mt-1">
              <ApmSection scope="project" workdir={project.workdir} />
            </div>
          )}

          {activeProjectPluginTab && (
            <div className="flex flex-col gap-5 -mt-1">
              <PluginSettingsTabContent
                tab={activeProjectPluginTab}
                project={{ id: project.id, workdir: project.workdir }}
              />
            </div>
          )}

          {saveError && (
            <div className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded px-3 py-2">
              {saveError}
            </div>
          )}
        </ScrollArea>
      </div>

      {showCreateDirModal && (
        <Modal
          isOpen={showCreateDirModal}
          onClose={() => setShowCreateDirModal(false)}
          title={t({ en: 'Directory not found', fr: 'Dossier introuvable' })}
          size="md"
          footer={
            <FooterButtons
              onCancel={() => setShowCreateDirModal(false)}
              onConfirm={handleCreateDirectory}
              confirmLabel={t({ en: 'Create', fr: 'Créer' })}
              confirmClassName="bg-accent-primary"
            />
          }
        >
          <p className="text-sm text-text-primary">
            {t({ en: 'The directory', fr: 'Le dossier' })}{' '}
            <code className="text-xs bg-bg-tertiary px-1 rounded">{resolvedPath}</code>{' '}
            {t({ en: 'does not exist.', fr: "n'existe pas." })}
          </p>
          <p className="text-sm text-text-muted mt-2">
            {t({ en: 'Would you like to create it?', fr: 'Souhaitez-vous le créer ?' })}
          </p>
        </Modal>
      )}

      {showMigrationWarning && (
        <Modal
          isOpen={showMigrationWarning}
          onClose={() => setShowMigrationWarning(false)}
          title={t({ en: 'Orphaned workspaces', fr: 'Workspaces orphelins' })}
          size="md"
          footer={
            <FooterButtons
              onCancel={() => setShowMigrationWarning(false)}
              onConfirm={handleConfirmMigration}
              confirmLabel={t({ en: 'Confirm change', fr: 'Confirmer le changement' })}
              confirmClassName="bg-red-500"
            />
          }
        >
          <p className="text-sm text-text-primary">
            {t(
              {
                en: {
                  one: '{{count}} existing workspace will not be migrated and will become inaccessible:',
                  other: '{{count}} existing workspaces will not be migrated and will become inaccessible:',
                },
                fr: {
                  one: '{{count}} workspace existant ne sera pas migré et deviendra inaccessible :',
                  other: '{{count}} workspaces existants ne seront pas migrés et deviendront inaccessibles :',
                },
              },
              { count: pendingWorkspaces.length },
            )}
          </p>
          <ul className="mt-2 space-y-1">
            {pendingWorkspaces.map((ws) => (
              <li key={ws.name} className="text-sm font-mono text-text-muted">
                {ws.name}
              </li>
            ))}
          </ul>
          <p className="text-sm text-text-muted mt-3">
            {t({
              en: 'Existing workspaces will remain in the old location but will no longer be accessible from this project.',
              fr: 'Les workspaces existants resteront dans leur ancien emplacement mais ne seront plus accessibles depuis ce projet.',
            })}
          </p>
        </Modal>
      )}
      {showAddUserServer && (
        <Modal
          isOpen
          onClose={() => {
            setShowAddUserServer(false)
            setUserSaveError(null)
            setUserForm(DEFAULT_MCP_FORM_DATA)
          }}
          title={t({ en: 'Add Project MCP Server', fr: 'Ajouter un serveur MCP au projet' })}
          size="sm"
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-text-secondary mb-1">{t({ en: 'Name', fr: 'Nom' })}</label>
              <input
                value={userForm.name}
                onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                placeholder={t({ en: 'e.g. home-assistant', fr: 'ex. home-assistant' })}
                className="w-full px-2 py-1.5 bg-bg-tertiary border border-border rounded text-sm font-mono focus:outline-none focus:ring-1 focus:ring-accent-primary"
              />
            </div>
            <McpServerFormFields formData={userForm} onChange={setUserForm} />
            {userSaveError && <p className="text-xs text-accent-error">{userSaveError}</p>}
            <McpFormActions
              saving={userSaving}
              saveLabel={t({ en: 'Add', fr: 'Ajouter' })}
              savingLabel={t({ en: 'Adding...', fr: 'Ajout…' })}
              onCancel={() => {
                setShowAddUserServer(false)
                setUserSaveError(null)
                setUserSaving(false)
                setUserForm(DEFAULT_MCP_FORM_DATA)
              }}
              onSave={handleAddProjectMcpServer}
            />
          </div>
        </Modal>
      )}

      {editingUserServer !== null && (
        <Modal
          isOpen
          onClose={() => {
            setEditingUserServer(null)
            setUserSaveError(null)
          }}
          title={t(
            { en: 'Edit Project MCP Server: {{name}}', fr: 'Modifier le serveur MCP du projet : {{name}}' },
            { name: editingUserServer },
          )}
          size="sm"
        >
          <div className="space-y-3">
            <McpServerFormFields formData={userForm} onChange={setUserForm} />
            {userSaveError && <p className="text-xs text-accent-error">{userSaveError}</p>}
            <McpFormActions
              saving={userSaving}
              saveLabel={t({ en: 'Save', fr: 'Enregistrer' })}
              savingLabel={t({ en: 'Saving...', fr: 'Enregistrement…' })}
              onCancel={() => {
                setEditingUserServer(null)
                setUserSaveError(null)
                setUserSaving(false)
                setUserForm(DEFAULT_MCP_FORM_DATA)
              }}
              onSave={handleUpdateProjectMcpServer}
            />
          </div>
        </Modal>
      )}

      {editingApmServer && (
        <Modal
          isOpen
          onClose={() => {
            setEditingApmServer(null)
            setApmSaveError(null)
          }}
          title={t(
            { en: 'Edit MCP Server: {{name}}', fr: 'Modifier le serveur MCP : {{name}}' },
            { name: editingApmServer.name },
          )}
          size="sm"
          footer={
            <FooterButtons
              onCancel={() => {
                setEditingApmServer(null)
                setApmSaveError(null)
              }}
              onConfirm={handleSaveApmServer}
              confirmLabel={t({ en: 'Save', fr: 'Enregistrer' })}
              confirmClassName="bg-accent-primary"
            />
          }
        >
          <div className="space-y-3">
            <McpServerFormFields formData={apmForm} onChange={setApmForm} lockStructure />
            {apmSaveError ? <p className="text-xs text-accent-error">{apmSaveError}</p> : null}
          </div>
        </Modal>
      )}
    </Modal>
  )
}

interface McpServerListProps {
  servers: McpServerInfo[]
  expandedServers: Set<string>
  toggleExpand: (name: string) => void
  isServerDisabled: (name: string) => boolean
  toggleServer: (name: string) => void
  isToolDisabled: (serverName: string, toolName: string) => boolean
  toggleTool: (serverName: string, toolName: string) => void
  onEdit?: (server: McpServerInfo) => void
  onDelete?: (name: string) => void
}

function McpServerList({
  servers,
  expandedServers,
  toggleExpand,
  isServerDisabled,
  toggleServer,
  isToolDisabled,
  toggleTool,
  onEdit,
  onDelete,
}: McpServerListProps) {
  const t = useT()
  if (servers.length === 0) return null
  return (
    <div className="space-y-2">
      {servers.map((server) => {
        const effectiveDisabled = isServerDisabled(server.name)
        return (
          <McpServerCard
            key={server.name}
            server={server}
            expanded={expandedServers.has(server.name)}
            onToggleExpand={toggleExpand}
            serverToggleEnabled={!effectiveDisabled}
            onServerToggle={() => toggleServer(server.name)}
            tools={server.tools.map((tool) => ({
              ...tool,
              enabled: !isToolDisabled(server.name, tool.name),
            }))}
            onToolToggle={(toolName) => toggleTool(server.name, toolName)}
            statusDot={mcpStatusDot(effectiveDisabled ? 'disabled' : server.status)}
            statusColor={mcpStatusColor(effectiveDisabled ? 'disabled' : server.status)}
            actions={
              onEdit || onDelete ? (
                <>
                  {onEdit && (
                    <button
                      type="button"
                      onClick={() => onEdit(server)}
                      className="px-2 py-1 rounded text-xs font-medium text-text-muted hover:text-text-primary hover:bg-bg-primary transition-colors"
                    >
                      {t({ en: 'Edit', fr: 'Modifier' })}
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(server.name)}
                      className="px-2 py-1 rounded text-xs font-medium text-accent-error/80 hover:text-accent-error hover:bg-accent-error/10 transition-colors"
                    >
                      {t({ en: 'Remove', fr: 'Supprimer' })}
                    </button>
                  )}
                </>
              ) : null
            }
          />
        )
      })}
    </div>
  )
}

function FooterButtons({
  onCancel,
  onConfirm,
  confirmLabel,
  confirmClassName,
}: {
  onCancel: () => void
  onConfirm: () => void
  confirmLabel: string
  confirmClassName: string
}) {
  const t = useT()
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="px-4 py-2 text-sm font-medium rounded bg-bg-tertiary text-text-primary hover:bg-border transition-colors"
      >
        {t({ en: 'Cancel', fr: 'Annuler' })}
      </button>
      <button
        type="button"
        onClick={onConfirm}
        className={`px-4 py-2 text-sm font-medium rounded text-white hover:opacity-90 transition-colors ${confirmClassName}`}
      >
        {confirmLabel}
      </button>
    </div>
  )
}
