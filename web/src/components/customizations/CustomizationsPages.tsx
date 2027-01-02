import { useEffect, useState } from 'react'
import { authFetch } from '../../lib/api'
import { useT } from '../../hooks/useT'
import { useResource } from '../../hooks/useResource'
import { usePlugins } from '../../hooks/usePlugins'
import { useLocalizedString } from '../../hooks/useLocalizedString'
import { Button } from '../shared/Button'
import { Input } from '../shared/Input'
import { Toggle } from '../shared/Toggle'
import { ChevronDownIcon, EyeIcon, PencilIcon, PlusIcon, ReloadIcon } from '../shared/icons'
import {
  projectMcpServersResource,
  workspaceConfigResource,
  saveWorkspaceConfig,
  reloadMcpServer,
  skillsResource,
  skillResource,
  instructionsResource,
  saveInstruction,
  agentToolsResource,
  pluginRegistryResource,
  type McpServerInfo,
  type InstructionFileEntry,
  type WorkspaceConfigResponse,
} from '../../lib/resources'
import { toggleSkill, updateSkill, type SkillFull, type SkillInfo } from '../../lib/skills-actions'
import { setPluginEnabled, installPlugin } from '../../lib/plugin-actions'
import { openSettings, type Tab as SettingsTab } from '../settings/GlobalSettingsModal'
import { ProjectDefaultAgentField } from '../settings/ProjectDefaultAgentField'
import { AgentsModal } from '../settings/AgentsModal'
import { CommandsModal } from '../settings/CommandsModal'
import { WorkflowsModal } from '../settings/WorkflowsModal'
import { ScriptsModal } from '../settings/ScriptsModal'
import { SkillEditModal, type SkillEditValues } from '../settings/SkillEditModal'
import { AutoSkillsList } from '../settings/AutoSkillsList'
import { McpOAuthPanel } from '../settings/tabs/ToolsTab'
import { McpServerCard } from '../settings/McpServerCard'
import { McpServerEditModal } from '../settings/McpServerEditModal'
import { ApmSection } from '../settings/ApmSection'
import { WhitelistSettingsForm } from '../settings/WhitelistSettingsForm'
import { PluginSettingsForm } from '../plugins/PluginSettingsForm'
import { CORE_PLUGIN_ID } from '@shared/danger-levels.js'
import { PluginSettingsTabContent } from '../settings/PluginSettingsTabContent'
import { PluginLogo } from '../shared/PluginLogo'
import { TextDocModal } from '../shared/TextDocModal'
import { mcpStatusColor, mcpStatusDot, mcpOAuthAvailable, formatTokens } from '../../lib/mcp-utils'
import { useProjects } from '../../hooks/useProjects'
import { useProjectMcpOverrides } from './useProjectMcpOverrides'
import { useSessionMcpOverrides } from './useSessionMcpOverrides'
import { useSessionScope } from '../../stores/session/session-scope'
import { useProjectStore } from '../../stores/project'

const DOCS_URL = 'https://github.com/JamesDAdams/openfox#readme'

interface PageProps {
  workdir?: string
  onClose: () => void
}

function PageHeader({
  title,
  description,
  learnMore,
  onOpenSettings,
  settingsLabel,
  settingsTab,
  onClose,
}: {
  title: string
  description: string
  learnMore?: string
  onOpenSettings?: boolean
  settingsLabel?: string
  settingsTab?: SettingsTab
  onClose: () => void
}) {
  const t = useT()
  return (
    <div className="mb-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-semibold text-text-primary">{title}</h2>
        {onOpenSettings && settingsTab ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onClose()
              openSettings(settingsTab)
            }}
          >
            {settingsLabel ?? t({ en: 'Open settings', fr: 'Ouvrir les paramètres' })}
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-text-muted mt-1">{description}</p>
      {learnMore ? (
        <a href={DOCS_URL} target="_blank" rel="noreferrer" className="text-sm text-accent-primary hover:underline">
          {learnMore}
        </a>
      ) : null}
    </div>
  )
}

function SearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <Input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="w-full mb-4 text-sm"
    />
  )
}

function PageShell({
  title,
  description,
  learnMore,
  settingsTab,
  settingsLabel,
  onClose,
  searchPlaceholder,
  children,
}: {
  title: string
  description: string
  learnMore?: string
  settingsTab?: SettingsTab
  settingsLabel?: string
  onClose: () => void
  searchPlaceholder?: string
  children: React.ReactNode
}) {
  const [query, setQuery] = useState('')
  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        learnMore={learnMore}
        onOpenSettings={Boolean(settingsTab)}
        settingsLabel={settingsLabel}
        settingsTab={settingsTab}
        onClose={onClose}
      />
      {searchPlaceholder ? <SearchInput value={query} onChange={setQuery} placeholder={searchPlaceholder} /> : null}
      {children}
    </div>
  )
}

function PlaceholderPage({
  title,
  description,
  searchPlaceholder,
  emptyMessage,
  onClose,
}: {
  title: string
  description: string
  searchPlaceholder: string
  emptyMessage: string
  onClose: () => void
}) {
  return (
    <PageShell title={title} description={description} searchPlaceholder={searchPlaceholder} onClose={onClose}>
      <EmptyState message={emptyMessage} />
    </PageShell>
  )
}

function Group({
  title,
  count,
  action,
  defaultOpen = true,
  children,
}: {
  title: string
  count: number
  action?: React.ReactNode
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  // A group collapsed by default opens itself while the user is searching.
  useEffect(() => setOpen(defaultOpen), [defaultOpen])
  return (
    <section>
      <div className="flex items-center gap-1 py-1">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex items-center gap-2 text-sm text-text-primary hover:text-accent-primary transition-colors"
        >
          <ChevronDownIcon className="w-3.5 h-3.5 text-text-muted" rotate={open ? 0 : -90} />
          <span className="font-medium">{title}</span>
          <span className="text-xs text-text-muted">{count}</span>
        </button>
        {action ? <div className="ml-auto flex items-center gap-1">{action}</div> : null}
      </div>
      {open ? <div className="pl-6 flex flex-col">{children}</div> : null}
    </section>
  )
}

function Row({
  name,
  subtitle,
  icon,
  badge,
  right,
  wrapSubtitle = false,
}: {
  name: React.ReactNode
  subtitle?: React.ReactNode
  icon?: React.ReactNode
  badge?: React.ReactNode
  right?: React.ReactNode
  wrapSubtitle?: boolean
}) {
  return (
    <div
      className={`flex ${wrapSubtitle ? 'items-start' : 'items-center'} justify-between gap-3 py-2 border-b border-border/40 last:border-0`}
    >
      <div className={`min-w-0 flex-1 flex ${wrapSubtitle ? 'items-start' : 'items-center'} gap-2`}>
        {icon}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-medium text-text-primary truncate">{name}</span>
            {badge}
          </div>
          {subtitle ? (
            <div className={`text-xs text-text-muted ${wrapSubtitle ? 'whitespace-pre-wrap break-words' : 'truncate'}`}>
              {subtitle}
            </div>
          ) : null}
        </div>
      </div>
      {right ? <div className="flex items-center gap-2 shrink-0">{right}</div> : null}
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return <div className="text-sm text-text-muted py-10 text-center">{message}</div>
}

function AddButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors"
    >
      <PlusIcon className="w-3.5 h-3.5" />
    </button>
  )
}

function IconAction({ onClick, label, icon }: { onClick: () => void; label: string; icon: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="p-1.5 rounded text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors"
    >
      {icon}
    </button>
  )
}

function findMatches<T>(items: T[], query: string, text: (item: T) => string): T[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return items
  return items.filter((item) => text(item).toLowerCase().includes(needle))
}

// ── Browse ──────────────────────────────────────────────────────────────────

export function BrowsePage({ onClose }: PageProps) {
  const t = useT()
  const { data: registry, loading } = useResource(pluginRegistryResource)
  const { plugins, refresh } = usePlugins()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const installedIds = new Set(plugins.map((plugin) => plugin.id))
  const entries = findMatches(registry?.plugins ?? [], query, (entry) => `${entry.displayName} ${entry.name}`)

  const install = async (name: string, githubUrl: string) => {
    setBusy(name)
    setError(null)
    const result = await installPlugin({ githubUrl })
    if (!result.ok) setError(result.error ?? t({ en: 'Install failed', fr: 'Échec de l’installation' }))
    await refresh()
    setBusy(null)
  }

  return (
    <div>
      <PageHeader
        title={t({ en: 'Browse customizations', fr: 'Parcourir les personnalisations' })}
        description={t({
          en: 'Tailor your agent to your tools, your team, and your workflow.',
          fr: 'Adaptez votre agent à vos outils, votre équipe et votre flux de travail.',
        })}
        learnMore={t({ en: 'Learn more', fr: 'En savoir plus' })}
        onClose={onClose}
      />
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={t({ en: 'Search plugins and more...', fr: 'Rechercher des plugins et plus...' })}
      />
      {error ? <p className="text-xs text-accent-error mb-2">{error}</p> : null}
      <Group title={t({ en: 'OpenFox registry', fr: 'Registre OpenFox' })} count={entries.length}>
        {loading && entries.length === 0 ? (
          <EmptyState message={t({ en: 'Loading...', fr: 'Chargement...' })} />
        ) : entries.length === 0 ? (
          <EmptyState message={t({ en: 'No registry entries found.', fr: 'Aucune entrée trouvée.' })} />
        ) : (
          entries.map((entry) => {
            const installed = installedIds.has(entry.name)
            return (
              <Row
                key={entry.name}
                icon={<PluginLogo icon={entry.icon} logo={entry.logo} className="w-6 h-6" />}
                name={entry.displayName}
                subtitle={entry.description}
                wrapSubtitle
                right={
                  <Button
                    variant={installed ? 'secondary' : 'primary'}
                    size="sm"
                    disabled={installed || busy === entry.name}
                    onClick={() => void install(entry.name, entry.githubUrl)}
                  >
                    {installed
                      ? t({ en: 'Installed', fr: 'Installé' })
                      : busy === entry.name
                        ? t({ en: 'Installing...', fr: 'Installation...' })
                        : t({ en: 'Install', fr: 'Installer' })}
                  </Button>
                }
              />
            )
          })
        )}
      </Group>
    </div>
  )
}

// ── Plugins ─────────────────────────────────────────────────────────────────

export function PluginsPage({ onClose }: PageProps) {
  const t = useT()
  const { plugins, refresh } = usePlugins()
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const visible = findMatches(plugins, query, (plugin) => `${plugin.displayName} ${plugin.id}`)

  const toggle = async (pluginId: string, enabled: boolean) => {
    setBusy(pluginId)
    setError(null)
    const result = await setPluginEnabled(pluginId, enabled)
    if (!result.ok) setError(result.error ?? t({ en: 'Toggle failed', fr: 'Échec de la bascule' }))
    await refresh()
    setBusy(null)
  }

  return (
    <div>
      <PageHeader
        title={t({ en: 'Plugins', fr: 'Plugins' })}
        description={t({
          en: 'Extend your AI agent with plugins that add commands, skills, agents and MCP servers.',
          fr: 'Étendez votre agent avec des plugins qui ajoutent commandes, compétences, agents et serveurs MCP.',
        })}
        learnMore={t({ en: 'Learn more about plugins', fr: 'En savoir plus sur les plugins' })}
        onOpenSettings
        settingsLabel={t({ en: 'Manage', fr: 'Gérer' })}
        settingsTab="plugins"
        onClose={onClose}
      />
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={t({ en: 'Search plugins...', fr: 'Rechercher des plugins...' })}
      />
      {error ? <p className="text-xs text-accent-error mb-2">{error}</p> : null}
      <Group
        title={t({ en: 'User', fr: 'Utilisateur' })}
        count={visible.length}
        action={
          <AddButton onClick={() => openSettings('plugins')} label={t({ en: 'Add plugin', fr: 'Ajouter un plugin' })} />
        }
      >
        {visible.length === 0 ? (
          <EmptyState message={t({ en: 'No plugins installed.', fr: 'Aucun plugin installé.' })} />
        ) : (
          visible.map((plugin) => (
            <Row
              key={plugin.id}
              icon={<PluginLogo icon={plugin.icon} logo={plugin.logo} className="w-6 h-6" />}
              name={plugin.displayName}
              subtitle={`${plugin.id} · v${plugin.version}`}
              right={
                <Toggle
                  enabled={plugin.enabled}
                  disabled={busy === plugin.id}
                  onClick={() => void toggle(plugin.id, !plugin.enabled)}
                  label={plugin.displayName}
                />
              }
            />
          ))
        )}
      </Group>
    </div>
  )
}

// ── Canvases (placeholder) ──────────────────────────────────────────────────

export function CanvasesPage({ onClose }: PageProps) {
  const t = useT()
  return (
    <PlaceholderPage
      title={t({ en: 'Canvases', fr: 'Canevas' })}
      description={t({
        en: 'Canvases are interactive views for agent output. Not available yet.',
        fr: 'Les canevas sont des vues interactives pour la sortie de l’agent. Pas encore disponibles.',
      })}
      searchPlaceholder={t({ en: 'Search canvases...', fr: 'Rechercher des canevas...' })}
      emptyMessage={t({ en: 'No canvases available yet.', fr: 'Aucun canevas disponible pour l’instant.' })}
      onClose={onClose}
    />
  )
}

// ── MCP Servers ─────────────────────────────────────────────────────────────

export function McpServersPage({ workdir, onClose }: PageProps) {
  const t = useT()
  const { data: serversData, refresh } = useResource(projectMcpServersResource, workdir ?? '')
  const servers = serversData ?? []
  const { isServerDisabled, isToolDisabled, setServerDisabled, setToolDisabled, setAllToolsDisabled } =
    useProjectMcpOverrides(workdir)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<{ server: McpServerInfo | null; workdir?: string } | null>(null)

  const workspaceServers = findMatches(
    servers.filter((server) => Boolean(server.projectWorkdir)),
    query,
    (server) => `${server.name} ${server.config.description ?? ''}`,
  )
  const userServers = findMatches(
    servers.filter((server) => !server.projectWorkdir),
    query,
    (server) => `${server.name} ${server.config.description ?? ''}`,
  )

  const toggleExpand = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const reloadServer = async (server: McpServerInfo) => {
    setError(null)
    const result = await reloadMcpServer(server.name, server.projectWorkdir)
    if (!result.ok) setError(result.error ?? t({ en: 'Reload failed', fr: 'Échec du rechargement' }))
    await refresh()
  }

  const removeServer = async (server: McpServerInfo) => {
    setError(null)
    const scopeQuery = server.projectWorkdir ? `?workdir=${encodeURIComponent(server.projectWorkdir)}` : ''
    try {
      const res = await authFetch(`/api/mcp/servers/${encodeURIComponent(server.name)}${scopeQuery}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error((data as { error?: string }).error ?? t({ en: 'Remove failed', fr: 'Échec de la suppression' }))
      }
      window.dispatchEvent(new CustomEvent('mcp-servers-changed'))
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const renderServer = (server: McpServerInfo) => {
    const disabled = isServerDisabled(server)
    const status = disabled ? 'disabled' : server.status
    const key = `${server.projectWorkdir ?? ''}:${server.name}`
    return (
      <McpServerCard
        key={key}
        server={server}
        expanded={expanded.has(key)}
        onToggleExpand={() => toggleExpand(key)}
        serverToggleEnabled={!disabled}
        onServerToggle={() => void setServerDisabled(server.name, !disabled)}
        onReload={() => reloadServer(server)}
        tools={server.tools.map((tool) => ({ ...tool, enabled: !isToolDisabled(server.name, tool.name) }))}
        onToolToggle={(toolName) => void setToolDisabled(server.name, toolName, !isToolDisabled(server.name, toolName))}
        onToggleAllTools={(enabled) => void setAllToolsDisabled(server, !enabled)}
        statusDot={mcpStatusDot(status)}
        statusColor={mcpStatusColor(status)}
        onEdit={() => setEditing({ server })}
        onDelete={server.source === 'apm' ? undefined : () => void removeServer(server)}
        authPanel={
          mcpOAuthAvailable(server.config) ? (
            <McpOAuthPanel
              serverName={server.name}
              workdir={server.projectWorkdir}
              clientNameHint={server.config.oauthClientName}
              onChanged={() => void refresh()}
            />
          ) : null
        }
      />
    )
  }

  return (
    <div>
      <PageHeader
        title={t({ en: 'MCP Servers (project)', fr: 'Serveurs MCP (projet)' })}
        description={t({
          en: 'An open standard that lets AI use external tools and services. MCP servers provide tools for file operations, databases, APIs and more.',
          fr: 'Un standard ouvert qui permet à l’IA d’utiliser des outils et services externes. Les serveurs MCP fournissent des outils pour les fichiers, bases de données, API et plus.',
        })}
        learnMore={t({ en: 'Learn more about MCP servers', fr: 'En savoir plus sur les serveurs MCP' })}
        onOpenSettings
        settingsLabel={t({ en: 'Manage', fr: 'Gérer' })}
        settingsTab="tools"
        onClose={onClose}
      />
      {editing ? (
        <McpServerEditModal
          server={editing.server}
          workdir={editing.workdir ?? workdir}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            await refresh()
          }}
        />
      ) : null}
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={t({ en: 'Search MCP servers...', fr: 'Rechercher des serveurs MCP...' })}
      />
      {error ? <p className="text-xs text-accent-error mb-2">{error}</p> : null}
      <Group
        title={t({ en: 'Workspace', fr: 'Espace de travail' })}
        count={workspaceServers.length}
        action={
          <AddButton
            onClick={() => setEditing({ server: null, workdir })}
            label={t({ en: 'Add MCP server', fr: 'Ajouter un serveur MCP' })}
          />
        }
      >
        {workspaceServers.map(renderServer)}
      </Group>
      <Group
        title={t({ en: 'User', fr: 'Utilisateur' })}
        count={userServers.length}
        action={
          <AddButton
            onClick={() => setEditing({ server: null })}
            label={t({ en: 'Add MCP server', fr: 'Ajouter un serveur MCP' })}
          />
        }
      >
        {userServers.length === 0 ? (
          <EmptyState message={t({ en: 'No MCP servers configured.', fr: 'Aucun serveur MCP configuré.' })} />
        ) : (
          userServers.map(renderServer)
        )}
      </Group>
    </div>
  )
}

// ── MCP Servers (current conversation) ──────────────────────────────────────

export function McpSessionPage({ workdir, onClose }: PageProps) {
  const t = useT()
  const sessionId = useSessionScope()
  const { servers, isServerDisabled, setServerDisabled } = useSessionMcpOverrides(sessionId ?? undefined, workdir)
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const visible = findMatches(servers, query, (server) => `${server.name} ${server.config.description ?? ''}`)

  const toggleExpand = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <div>
      <PageHeader
        title={t({ en: 'MCP Servers (conversation)', fr: 'Serveurs MCP (conversation)' })}
        description={t({
          en: 'MCP servers enabled for the current conversation only. Changes here do not touch the project settings.',
          fr: 'Serveurs MCP activés pour la conversation en cours uniquement. Les modifications ici ne touchent pas aux réglages du projet.',
        })}
        onClose={onClose}
      />
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={t({ en: 'Search MCP servers...', fr: 'Rechercher des serveurs MCP...' })}
      />
      {!sessionId ? (
        <EmptyState message={t({ en: 'No conversation selected.', fr: 'Aucune conversation sélectionnée.' })} />
      ) : visible.length === 0 ? (
        <EmptyState message={t({ en: 'No MCP servers configured.', fr: 'Aucun serveur MCP configuré.' })} />
      ) : (
        <div className="space-y-2">
          {visible.map((server) => {
            const disabled = isServerDisabled(server)
            const key = `${server.projectWorkdir ?? ''}:${server.name}`
            return (
              <McpServerCard
                key={key}
                server={server}
                expanded={expanded.has(key)}
                onToggleExpand={() => toggleExpand(key)}
                serverToggleEnabled={!disabled}
                onServerToggle={() => void setServerDisabled(server, !disabled)}
                tools={server.tools}
                onToolToggle={() => {}}
                toolsReadOnly
                statusDot={mcpStatusDot(disabled ? 'disabled' : server.status)}
                statusColor={mcpStatusColor(disabled ? 'disabled' : server.status)}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Skills ──────────────────────────────────────────────────────────────────

export function SkillsPage({ workdir, onClose }: PageProps) {
  const t = useT()
  const { data, refresh } = useResource(skillsResource, workdir)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<{ skill: SkillFull; path: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const workspace = findMatches(data?.projectItems ?? [], query, (skill) => skill.name)
  const user = findMatches(data?.userItems ?? [], query, (skill) => skill.name)
  const pluginSkills = findMatches(
    (data?.items ?? []).filter((skill) => skill.source === 'plugin'),
    query,
    (skill) => `${skill.name} ${skill.description ?? ''}`,
  )
  const builtIn = findMatches(data?.defaults ?? [], query, (skill) => skill.name)

  const openEdit = async (skill: SkillInfo) => {
    setError(null)
    const full = await skillResource.refresh(skill.id, workdir)
    if (!full) {
      setError(t({ en: 'Could not load this skill.', fr: 'Impossible de charger cette compétence.' }))
      return
    }
    setEditing({ skill: full, path: skill.path ?? skill.id })
  }

  const saveEdit = async (values: SkillEditValues) => {
    if (!editing) return
    setSaving(true)
    setError(null)
    const result = await updateSkill(
      editing.skill.metadata.id,
      {
        ...editing.skill,
        metadata: {
          ...editing.skill.metadata,
          name: values.name,
          description: values.description,
          version: values.version,
        },
        prompt: values.prompt,
      },
      workdir,
    )
    setSaving(false)
    if (!result.success) {
      setError(result.error ?? t({ en: 'Failed to save skill.', fr: 'Échec de l’enregistrement de la compétence.' }))
      return
    }
    await refresh()
    setEditing(null)
  }

  const toggleEnabled = (skill: SkillInfo) => {
    void toggleSkill(skill.id, workdir)
  }

  return (
    <div>
      <PageHeader
        title={t({ en: 'Skills', fr: 'Compétences' })}
        description={t({
          en: 'Folders of instructions, scripts and resources that the agent loads when relevant to perform specialized tasks.',
          fr: 'Dossiers d’instructions, de scripts et de ressources que l’agent charge au besoin pour des tâches spécialisées.',
        })}
        learnMore={t({ en: 'Learn more about agent skills', fr: 'En savoir plus sur les compétences' })}
        onOpenSettings
        settingsLabel={t({ en: 'Manage', fr: 'Gérer' })}
        settingsTab="skills"
        onClose={onClose}
      />
      <SkillEditModal
        skill={editing?.skill ?? null}
        saving={saving}
        error={error ?? undefined}
        onSave={(values) => void saveEdit(values)}
        onClose={() => setEditing(null)}
      />
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={t({ en: 'Search skills...', fr: 'Rechercher des compétences...' })}
      />
      {error && !editing ? <p className="text-xs text-accent-error mb-2">{error}</p> : null}
      <Group
        title={t({ en: 'Workspace', fr: 'Espace de travail' })}
        count={workspace.length}
        action={
          <AddButton
            onClick={() => openSettings('skills')}
            label={t({ en: 'Add skill', fr: 'Ajouter une compétence' })}
          />
        }
      >
        <AutoSkillsList
          skills={workspace}
          onToggle={toggleEnabled}
          onEdit={(skill) => void openEdit(skill)}
          workdir={workdir}
        />
      </Group>
      <Group
        title={t({ en: 'User', fr: 'Utilisateur' })}
        count={user.length}
        action={
          <AddButton
            onClick={() => openSettings('skills')}
            label={t({ en: 'Add skill', fr: 'Ajouter une compétence' })}
          />
        }
      >
        <AutoSkillsList
          skills={user}
          onToggle={toggleEnabled}
          onEdit={(skill) => void openEdit(skill)}
          workdir={workdir}
        />
      </Group>
      {pluginSkills.length > 0 ? (
        <Group title={t({ en: 'Plugins', fr: 'Plugins' })} count={pluginSkills.length}>
          <AutoSkillsList skills={pluginSkills} onToggle={toggleEnabled} workdir={workdir} />
        </Group>
      ) : null}
      <Group title={t({ en: 'Built-in', fr: 'Intégrées' })} count={builtIn.length}>
        <AutoSkillsList skills={builtIn} onToggle={toggleEnabled} workdir={workdir} />
      </Group>
    </div>
  )
}

// ── Instructions ────────────────────────────────────────────────────────────

export function InstructionsPage({ workdir, onClose }: PageProps) {
  const t = useT()
  const { data: files, refresh } = useResource(instructionsResource, workdir)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<{ file: InstructionFileEntry; mode: 'view' | 'edit' } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const all = findMatches(files ?? [], query, (file) => `${file.path} ${file.source}`)
  const workspace = all.filter((file) => file.source !== 'global')
  const user = all.filter((file) => file.source === 'global')

  const fileName = (path: string) => path.split('/').pop() || path

  const saveEdit = async (content: string) => {
    if (!editing) return
    setSaving(true)
    setError(null)
    const result = await saveInstruction(editing.file.path, editing.file.source, content, workdir)
    setSaving(false)
    if (!result.success) {
      setError(result.error ?? t({ en: 'Failed to save instructions.', fr: 'Échec de l’enregistrement.' }))
      return
    }
    await refresh()
    setEditing(null)
  }

  const rowActions = (file: InstructionFileEntry) => (
    <>
      <IconAction
        onClick={() => setEditing({ file, mode: 'edit' })}
        label={t({ en: 'Edit {{name}}', fr: 'Modifier {{name}}' }, { name: fileName(file.path) })}
        icon={<PencilIcon className="w-3.5 h-3.5" />}
      />
      <IconAction
        onClick={() => setEditing({ file, mode: 'view' })}
        label={t({ en: 'View {{name}}', fr: 'Voir {{name}}' }, { name: fileName(file.path) })}
        icon={<EyeIcon className="w-3.5 h-3.5" />}
      />
    </>
  )

  return (
    <div>
      <PageHeader
        title={t({ en: 'Instructions', fr: 'Instructions' })}
        description={t({
          en: 'Define common guidelines and rules that automatically influence how the AI generates code and handles development tasks.',
          fr: 'Définissez des règles et lignes directrices qui influencent automatiquement la génération de code et les tâches de développement.',
        })}
        learnMore={t({
          en: 'Learn more about custom instructions',
          fr: 'En savoir plus sur les instructions personnalisées',
        })}
        onOpenSettings
        settingsLabel={t({ en: 'Manage', fr: 'Gérer' })}
        settingsTab="instructions"
        onClose={onClose}
      />
      {editing ? (
        <TextDocModal
          title={t({ en: 'Instructions', fr: 'Instructions' })}
          subtitle={editing.file.path}
          value={editing.file.content}
          editable={editing.mode === 'edit'}
          saving={saving}
          error={error ?? undefined}
          onSave={(content) => void saveEdit(content)}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={t({ en: 'Search instructions...', fr: 'Rechercher des instructions...' })}
      />
      <Group
        title={t({ en: 'Workspace', fr: 'Espace de travail' })}
        count={workspace.length}
        action={
          <AddButton
            onClick={() => openSettings('instructions')}
            label={t({ en: 'Add instructions', fr: 'Ajouter des instructions' })}
          />
        }
      >
        {workspace.length === 0 ? (
          <EmptyState message={t({ en: 'No instruction files found.', fr: 'Aucun fichier d’instructions trouvé.' })} />
        ) : (
          workspace.map((file) => (
            <Row key={file.path} name={fileName(file.path)} subtitle={file.path} right={rowActions(file)} />
          ))
        )}
      </Group>
      <Group
        title={t({ en: 'User', fr: 'Utilisateur' })}
        count={user.length}
        action={
          <AddButton
            onClick={() => openSettings('instructions')}
            label={t({ en: 'Add instructions', fr: 'Ajouter des instructions' })}
          />
        }
      >
        {user.map((file) => (
          <Row
            key={file.path}
            name={file.path}
            subtitle={t({ en: 'Global instructions', fr: 'Instructions globales' })}
            right={rowActions(file)}
          />
        ))}
      </Group>
    </div>
  )
}

// ── Agents ──────────────────────────────────────────────────────────────────

export function AgentsPage({ workdir, onClose }: PageProps) {
  const t = useT()
  const { projects } = useProjects()
  const updateProject = useProjectStore((state) => state.updateProject)
  const project = projects.find((p) => p.workdir === workdir)
  const [savingDefault, setSavingDefault] = useState(false)

  const handleDefaultAgentChange = async (next: string) => {
    if (!project) return
    setSavingDefault(true)
    try {
      await updateProject(project.id, { defaultAgent: next === '' ? null : next })
    } finally {
      setSavingDefault(false)
    }
  }

  return (
    <div>
      <PageHeader
        title={t({ en: 'Agents', fr: 'Agents' })}
        description={t({
          en: 'Configure the AI to adopt different personas tailored to specific development tasks.',
          fr: 'Configurez l’IA pour adopter différentes personnalités adaptées à des tâches de développement.',
        })}
        learnMore={t({ en: 'Learn more about custom agents', fr: 'En savoir plus sur les agents personnalisés' })}
        onOpenSettings
        settingsLabel={t({ en: 'Manage', fr: 'Gérer' })}
        settingsTab="instructions"
        onClose={onClose}
      />
      {project && (
        <div className="mb-6 pb-6 border-b border-border">
          <ProjectDefaultAgentField
            id="customizations-default-agent"
            workdir={project.workdir}
            value={project.defaultAgent ?? ''}
            onChange={(next) => void handleDefaultAgentChange(next)}
            disabled={savingDefault}
          />
        </div>
      )}
      <AgentsModal isOpen onClose={onClose} projectDir={workdir} embedded />
    </div>
  )
}

// ── Commands / Workflows / Scripts ──────────────────────────────────────────

export function CommandsPage({ workdir, onClose }: PageProps) {
  return (
    <div>
      <CommandsModal isOpen onClose={onClose} projectDir={workdir} embedded />
    </div>
  )
}

export function WorkflowsPage({ workdir, onClose }: PageProps) {
  return (
    <div>
      <WorkflowsModal isOpen onClose={onClose} projectDir={workdir} embedded />
    </div>
  )
}

export function ScriptsPage({ workdir, onClose }: PageProps) {
  const sessionId = useSessionScope()
  return (
    <div>
      <ScriptsModal isOpen onClose={onClose} projectDir={workdir} sessionId={sessionId ?? undefined} embedded />
    </div>
  )
}

// ── Hooks (placeholder) ─────────────────────────────────────────────────────

export function HooksPage({ onClose }: PageProps) {
  const t = useT()
  return (
    <PlaceholderPage
      title={t({ en: 'Hooks', fr: 'Hooks' })}
      description={t({
        en: 'Commands that run at specific points in an agent session. Not available yet.',
        fr: 'Commandes exécutées à des moments précis d’une session d’agent. Pas encore disponibles.',
      })}
      searchPlaceholder={t({ en: 'Search hooks...', fr: 'Rechercher des hooks...' })}
      emptyMessage={t({ en: 'No hooks configured yet.', fr: 'Aucun hook configuré pour l’instant.' })}
      onClose={onClose}
    />
  )
}

// ── Tools ───────────────────────────────────────────────────────────────────

export function ToolsPage({ workdir, onClose }: PageProps) {
  const t = useT()
  const { data: toolsData, refresh } = useResource(agentToolsResource, workdir)
  const [query, setQuery] = useState('')
  const tools = findMatches(toolsData ?? [], query, (tool) => `${tool.name} ${tool.mcpServer ?? ''}`)

  const mcpGroups = new Map<string, typeof tools>()
  const builtIn: typeof tools = []
  for (const tool of tools) {
    if (tool.isMcp && tool.mcpServer) {
      const group = mcpGroups.get(tool.mcpServer) ?? []
      group.push(tool)
      mcpGroups.set(tool.mcpServer, group)
    } else {
      builtIn.push(tool)
    }
  }

  return (
    <div>
      <PageHeader
        title={t({ en: 'Tools', fr: 'Outils' })}
        description={t({
          en: 'Tools available to the agent. Toggle MCP tools from their server on the MCP Servers page.',
          fr: 'Outils disponibles pour l’agent. Activez ou désactivez les outils MCP depuis leur serveur dans la page Serveurs MCP.',
        })}
        onOpenSettings
        settingsLabel={t({ en: 'Manage', fr: 'Gérer' })}
        settingsTab="tools"
        onClose={onClose}
      />
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={t({ en: 'Type to search...', fr: 'Tapez pour rechercher...' })}
      />
      <Group
        title={t({ en: 'Built-in', fr: 'Intégrés' })}
        count={builtIn.length}
        action={
          <button
            type="button"
            onClick={() => void refresh()}
            aria-label={t({ en: 'Refresh tools', fr: 'Actualiser les outils' })}
            title={t({ en: 'Refresh tools', fr: 'Actualiser les outils' })}
            className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors"
          >
            <ReloadIcon className="w-3.5 h-3.5" />
          </button>
        }
      >
        {builtIn.length === 0 && mcpGroups.size === 0 ? (
          <EmptyState message={t({ en: 'No tools found.', fr: 'Aucun outil trouvé.' })} />
        ) : (
          builtIn.map((tool) => (
            <Row
              key={tool.name}
              name={tool.name}
              badge={
                tool.estimatedTokens !== undefined && tool.estimatedTokens > 0 ? (
                  <span className="text-xs text-text-muted shrink-0">
                    {t(
                      { en: '{{tokens}} tokens', fr: '{{tokens}} tokens' },
                      { tokens: formatTokens(tool.estimatedTokens) },
                    )}
                  </span>
                ) : undefined
              }
              subtitle={tool.description || tool.actions.join(' · ') || undefined}
              wrapSubtitle
            />
          ))
        )}
      </Group>
      {Array.from(mcpGroups.entries()).map(([serverName, serverTools]) => (
        <Group key={serverName} title={serverName} count={serverTools.length} defaultOpen={Boolean(query.trim())}>
          {serverTools.map((tool) => (
            <Row
              key={tool.name}
              name={tool.name.slice(serverName.length + 1)}
              badge={
                tool.estimatedTokens !== undefined && tool.estimatedTokens > 0 ? (
                  <span className="text-xs text-text-muted shrink-0">
                    {t(
                      { en: '{{tokens}} tokens', fr: '{{tokens}} tokens' },
                      { tokens: formatTokens(tool.estimatedTokens) },
                    )}
                  </span>
                ) : undefined
              }
              subtitle={
                tool.description || t({ en: 'MCP server {{name}}', fr: 'Serveur MCP {{name}}' }, { name: serverName })
              }
              wrapSubtitle
            />
          ))}
        </Group>
      ))}
    </div>
  )
}

// ── Workspace ───────────────────────────────────────────────────────────────

/** The project whose workdir the modal was opened on (session workdir or project workdir). */
function useWorkdirProject(workdir?: string) {
  const { projects } = useProjects()
  if (!workdir) return null
  return (
    projects.find((p) => p.workdir === workdir) ?? projects.find((p) => workdir.startsWith(p.workdir + '/')) ?? null
  )
}

export function WorkspacePage({ workdir, onClose }: PageProps) {
  const t = useT()
  const project = useWorkdirProject(workdir)
  const targetWorkdir = project?.workdir ?? workdir
  const { data: wsConfig, loading } = useResource(workspaceConfigResource, targetWorkdir ?? '')
  const [setupCmd, setSetupCmd] = useState('')
  const [rootDir, setRootDir] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSetupCmd(wsConfig?.setup?.join(' && ') ?? '')
    setRootDir(wsConfig?.rootDir ?? '')
  }, [wsConfig])

  const save = async () => {
    if (!targetWorkdir) return
    setSaving(true)
    setError(null)
    try {
      const payload: WorkspaceConfigResponse = {}
      const setup = setupCmd.trim()
        ? setupCmd
            .split('&&')
            .map((s) => s.trim())
            .filter(Boolean)
        : []
      payload.setup = setup
      payload.rootDir = rootDir.trim()
      await saveWorkspaceConfig(targetWorkdir, payload)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  if (!targetWorkdir) {
    return (
      <PlaceholderPage
        title={t({ en: 'Workspace', fr: 'Workspace' })}
        description={t({
          en: 'Workspace setup for the current project.',
          fr: 'Configuration du workspace du projet courant.',
        })}
        searchPlaceholder=""
        emptyMessage={t({ en: 'No project selected.', fr: 'Aucun projet sélectionné.' })}
        onClose={onClose}
      />
    )
  }

  return (
    <div>
      <PageHeader
        title={t({ en: 'Workspace', fr: 'Workspace' })}
        description={t({
          en: 'Workspace setup command and root directory for this project.',
          fr: 'Commande de configuration et dossier racine du workspace de ce projet.',
        })}
        onClose={onClose}
      />
      {error ? <p className="text-xs text-accent-error mb-2">{error}</p> : null}
      <div className="flex flex-col gap-4">
        <div>
          <label className="block text-sm font-medium text-text-primary mb-1">
            {t({ en: 'Workspace Setup Command', fr: 'Commande de configuration du workspace' })}
          </label>
          <p className="text-sm text-text-muted mb-2">
            {t({
              en: 'Command(s) to run after creating a workspace (shared clone). Chain several with &&.',
              fr: 'Commande(s) à exécuter après la création d’un workspace (clone partagé). Enchaînez-les avec &&.',
            })}
          </p>
          <input
            type="text"
            value={setupCmd}
            onChange={(e) => setSetupCmd(e.target.value)}
            placeholder="npm install --prefer-offline"
            disabled={loading || saving}
            className="w-full px-3 py-2 bg-bg-tertiary border border-border rounded text-sm font-mono focus:outline-none focus:ring-1 focus:ring-accent-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-text-primary mb-1">
            {t({ en: 'Workspace Root Directory', fr: 'Dossier racine du workspace' })}
          </label>
          <p className="text-sm text-text-muted mb-2">
            {t({
              en: 'Override the default workspace location. Leave empty to use the global directory.',
              fr: 'Remplacez l’emplacement par défaut du workspace. Laissez vide pour utiliser le dossier global.',
            })}
          </p>
          <input
            type="text"
            value={rootDir}
            onChange={(e) => setRootDir(e.target.value)}
            placeholder="/absolute/or/relative/path"
            disabled={loading || saving}
            className="w-full px-3 py-2 bg-bg-tertiary border border-border rounded text-sm font-mono focus:outline-none focus:ring-1 focus:ring-accent-primary"
          />
        </div>
        <div>
          <Button variant="primary" size="sm" disabled={loading || saving} onClick={() => void save()}>
            {saving ? t({ en: 'Saving…', fr: 'Enregistrement…' }) : t({ en: 'Save', fr: 'Enregistrer' })}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ── Default danger level ────────────────────────────────────────────────────

export function DangerLevelPage({ workdir, onClose }: PageProps) {
  const t = useT()
  const loc = useLocalizedString()
  const project = useWorkdirProject(workdir)
  const { contributions } = usePlugins()
  const pluginDangerLevels = contributions.dangerLevels ?? []
  const updateProject = useProjectStore((state) => state.updateProject)
  const [dangerLevel, setDangerLevel] = useState<string>(project?.dangerLevel ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setDangerLevel(project?.dangerLevel ?? '')
  }, [project?.dangerLevel])

  const apply = async (value: string) => {
    if (!project) return
    setDangerLevel(value)
    setSaving(true)
    setError(null)
    try {
      await updateProject(project.id, { dangerLevel: value || null })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  if (!project) {
    return (
      <PlaceholderPage
        title={t({ en: 'Default Danger Level', fr: 'Niveau de danger par défaut' })}
        description={t({
          en: 'Default danger level for new sessions in this project.',
          fr: 'Niveau de danger par défaut pour les nouvelles sessions de ce projet.',
        })}
        searchPlaceholder=""
        emptyMessage={t({ en: 'No project selected.', fr: 'Aucun projet sélectionné.' })}
        onClose={onClose}
      />
    )
  }

  const options: Array<{ id: string; label: string; description?: string }> = [
    {
      id: '',
      label: t({ en: 'Default', fr: 'Défaut' }),
      description: t({
        en: 'Follows the global default danger level (Normal).',
        fr: 'Suit le niveau de danger global par défaut (Normal).',
      }),
    },
    {
      id: 'normal',
      label: t({ en: 'Normal', fr: 'Normal' }),
      description: t({
        en: 'Normal mode — access to files outside the project or sensitive files requires user confirmation.',
        fr: 'Mode normal — l’accès aux fichiers hors du projet ou sensibles nécessite une confirmation.',
      }),
    },
    ...pluginDangerLevels.map((dl) => ({
      id: dl.id,
      label: loc(dl.label),
      description: dl.description ? loc(dl.description) : undefined,
    })),
    {
      id: 'dangerous',
      label: t({ en: 'Dangerous', fr: 'Dangereux' }),
      description: t({
        en: 'Dangerous mode — bypasses all path confirmations and auto-approves all file access.',
        fr: 'Mode dangereux — contourne toutes les confirmations de chemin et approuve automatiquement l’accès.',
      }),
    },
  ]

  // Whitelist levels (core-owned) keep their paths + rejection message editor right under the selector.
  const activeDl = pluginDangerLevels.find((d) => d.id === dangerLevel)
  const activeOption = options.find((option) => option.id === dangerLevel)

  return (
    <div>
      <PageHeader
        title={t({ en: 'Default Danger Level', fr: 'Niveau de danger par défaut' })}
        description={t({
          en: 'Default danger level for new sessions in this project. Existing sessions are not affected.',
          fr: 'Niveau de danger par défaut pour les nouvelles sessions de ce projet. Les sessions existantes ne sont pas affectées.',
        })}
        onClose={onClose}
      />
      {error ? <p className="text-xs text-accent-error mb-2">{error}</p> : null}
      <div className="flex items-center gap-1 px-1.5 py-1 rounded bg-bg-tertiary/50 w-fit flex-wrap">
        {options.map((option) => (
          <button
            key={option.id || 'default'}
            type="button"
            disabled={saving}
            onClick={() => void apply(option.id)}
            title={option.description}
            className={`px-3 py-1 text-sm font-medium rounded transition-colors ${
              dangerLevel === option.id
                ? 'bg-accent-primary/20 text-accent-primary border border-accent-primary/30'
                : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {activeOption?.description ? <p className="text-xs text-text-muted mt-2">{activeOption.description}</p> : null}
      {activeDl ? (
        <div className="mt-3 p-3 bg-bg-secondary border border-border rounded-lg">
          {activeDl.pluginId === CORE_PLUGIN_ID ? (
            <WhitelistSettingsForm projectId={project.id} dangerLevel={dangerLevel} />
          ) : (
            <PluginSettingsForm
              pluginId={activeDl.pluginId}
              scope="project"
              projectId={project.id}
              dangerLevel={dangerLevel}
              hideScopeSelector
            />
          )}
        </div>
      ) : null}
    </div>
  )
}

// ── APM ─────────────────────────────────────────────────────────────────────

export function ApmPage({ workdir, onClose }: PageProps) {
  const t = useT()
  const project = useWorkdirProject(workdir)
  const targetWorkdir = project?.workdir ?? workdir

  return (
    <div>
      <PageHeader
        title={t({ en: 'APM', fr: 'APM' })}
        description={t({
          en: 'APM packages installed in this project: skills, agents and MCP servers they add.',
          fr: 'Paquets APM installés dans ce projet : compétences, agents et serveurs MCP qu’ils ajoutent.',
        })}
        onClose={onClose}
      />
      {targetWorkdir ? (
        <ApmSection scope="project" workdir={targetWorkdir} />
      ) : (
        <EmptyState message={t({ en: 'No project selected.', fr: 'Aucun projet sélectionné.' })} />
      )}
    </div>
  )
}

// ── Plugin project tab (Multi-Repo, …) ──────────────────────────────────────

/** A plugin-contributed project settings tab, rendered outside the settings modal. */
function PluginTabPage({ page, workdir, onClose }: PageProps & { page: string }) {
  const t = useT()
  const { contributions } = usePlugins()
  const loc = useLocalizedString()
  const [, pluginId, tabId] = page.split(':')
  const tab = (contributions.settingsTabs ?? []).find((t) => t.pluginId === pluginId && t.id === tabId)
  const project = useWorkdirProject(workdir)
  if (!tab) return <EmptyState message={t({ en: 'This tab is unavailable.', fr: 'Cet onglet est indisponible.' })} />
  return (
    <div>
      <PageHeader
        title={loc(tab.label)}
        description={t(
          {
            en: 'Settings contributed by the {{plugin}} plugin for this project.',
            fr: 'Réglages fournis par le plugin {{plugin}} pour ce projet.',
          },
          { plugin: pluginId ?? '' },
        )}
        onClose={onClose}
      />
      <PluginSettingsTabContent
        tab={tab}
        project={project ? { id: project.id, workdir: project.workdir } : undefined}
      />
    </div>
  )
}

export function CustomizationsPageContent({
  page,
  workdir,
  onClose,
}: {
  page: string
  workdir?: string
  onClose: () => void
}) {
  const props: PageProps = { workdir, onClose }
  if (page.startsWith('plugin:')) {
    return <PluginTabPage page={page} workdir={workdir} onClose={onClose} />
  }
  switch (page) {
    case 'browse':
      return <BrowsePage {...props} />
    case 'plugins':
      return <PluginsPage {...props} />
    case 'canvases':
      return <CanvasesPage {...props} />
    case 'mcp':
      return <McpServersPage {...props} />
    case 'mcpSession':
      return <McpSessionPage {...props} />
    case 'skills':
      return <SkillsPage {...props} />
    case 'instructions':
      return <InstructionsPage {...props} />
    case 'agents':
      return <AgentsPage {...props} />
    case 'hooks':
      return <HooksPage {...props} />
    case 'commands':
      return <CommandsPage {...props} />
    case 'workflows':
      return <WorkflowsPage {...props} />
    case 'scripts':
      return <ScriptsPage {...props} />
    case 'tools':
      return <ToolsPage {...props} />
    case 'workspace':
      return <WorkspacePage {...props} />
    case 'dangerLevel':
      return <DangerLevelPage {...props} />
    case 'apm':
      return <ApmPage {...props} />
    default:
      return null
  }
}
