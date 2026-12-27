import { useState } from 'react'
import { authFetch } from '../../lib/api'
import { useT } from '../../hooks/useT'
import { useResource } from '../../hooks/useResource'
import { usePlugins } from '../../hooks/usePlugins'
import { Button } from '../shared/Button'
import { Input } from '../shared/Input'
import { Toggle } from '../shared/Toggle'
import { ChevronDownIcon, EyeIcon, PencilIcon, PlusIcon, ReloadIcon } from '../shared/icons'
import {
  projectMcpServersResource,
  skillsResource,
  skillResource,
  instructionsResource,
  saveInstruction,
  agentToolsResource,
  pluginRegistryResource,
  type McpServerInfo,
  type InstructionFileEntry,
} from '../../lib/resources'
import { toggleSkill, updateSkill, type SkillFull, type SkillInfo } from '../../lib/skills-actions'
import { setPluginEnabled, installPlugin } from '../../lib/plugin-actions'
import { openSettings, type Tab as SettingsTab } from '../settings/GlobalSettingsModal'
import { AgentsModal } from '../settings/AgentsModal'
import { SkillViewModal } from '../settings/SkillViewModal'
import { SkillEditModal, type SkillEditValues } from '../settings/SkillEditModal'
import { McpOAuthPanel } from '../settings/tabs/ToolsTab'
import { McpServerIcon } from '../shared/McpServerIcon'
import { ApmBadge } from '../settings/ApmBadge'
import { PluginLogo } from '../shared/PluginLogo'
import { TextDocModal } from '../shared/TextDocModal'
import { mcpStatusColor, mcpStatusDot, formatTokens } from '../../lib/mcp-utils'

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
  children,
}: {
  title: string
  count: number
  action?: React.ReactNode
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(true)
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
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [authOpen, setAuthOpen] = useState<string | null>(null)

  const workspaceServers = findMatches(
    servers.filter((server) => Boolean(server.projectWorkdir)),
    query,
    (server) => server.name,
  )
  const userServers = findMatches(
    servers.filter((server) => !server.projectWorkdir),
    query,
    (server) => server.name,
  )

  const toggleServer = async (server: McpServerInfo, disabled: boolean) => {
    setError(null)
    setBusy(server.name)
    try {
      const scopeQuery = server.projectWorkdir ? `?workdir=${encodeURIComponent(server.projectWorkdir)}` : ''
      const res = await authFetch(`/api/mcp/servers/${encodeURIComponent(server.name)}${scopeQuery}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ disabled }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error((data as { error?: string }).error ?? t({ en: 'Toggle failed', fr: 'Échec de la bascule' }))
      }
      window.dispatchEvent(new CustomEvent('mcp-servers-changed'))
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const renderServer = (server: McpServerInfo) => {
    const disabled = server.config.disabled === true
    const status = disabled ? 'disabled' : server.status
    const subtitle =
      server.config.description ??
      (server.config.command
        ? `${server.config.command} ${server.config.args?.join(' ') ?? ''}`
        : (server.config.url ?? undefined))
    return (
      <div key={`${server.projectWorkdir ?? ''}:${server.name}`}>
        <Row
          icon={
            <>
              <span className={`text-sm ${mcpStatusColor(status)}`}>{mcpStatusDot(status)}</span>
              <McpServerIcon icon={server.config.icon} />
            </>
          }
          name={server.name}
          badge={server.source === 'apm' ? <ApmBadge /> : undefined}
          subtitle={subtitle}
          right={
            <>
              {server.config.oauth ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setAuthOpen(authOpen === server.name ? null : server.name)}
                >
                  {t({ en: 'Sign In', fr: 'Se connecter' })}
                </Button>
              ) : null}
              <Toggle
                enabled={!disabled}
                disabled={busy === server.name}
                onClick={() => void toggleServer(server, !disabled)}
                label={server.name}
              />
            </>
          }
        />
        {authOpen === server.name && server.config.oauth ? (
          <div className="pb-2">
            <McpOAuthPanel serverName={server.name} onChanged={() => void refresh()} />
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title={t({ en: 'MCP Servers', fr: 'Serveurs MCP' })}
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
            onClick={() => openSettings('tools')}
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
            onClick={() => openSettings('tools')}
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

// ── Skills ──────────────────────────────────────────────────────────────────

export function SkillsPage({ workdir, onClose }: PageProps) {
  const t = useT()
  const { data, refresh } = useResource(skillsResource, workdir)
  const [query, setQuery] = useState('')
  const [viewing, setViewing] = useState<SkillInfo | null>(null)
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

  const renderSkill = (skill: SkillInfo, editable: boolean) => (
    <Row
      key={skill.id}
      name={skill.name}
      badge={
        skill.apm || (skill.estimatedTokens !== undefined && skill.estimatedTokens > 0) ? (
          <>
            {skill.apm ? <ApmBadge /> : null}
            {skill.estimatedTokens !== undefined && skill.estimatedTokens > 0 ? (
              <span className="text-xs text-text-muted shrink-0">
                {t(
                  { en: '{{tokens}} tokens', fr: '{{tokens}} tokens' },
                  { tokens: formatTokens(skill.estimatedTokens) },
                )}
              </span>
            ) : null}
          </>
        ) : undefined
      }
      subtitle={skill.path ?? skill.description}
      right={
        <>
          {editable ? (
            <IconAction
              onClick={() => void openEdit(skill)}
              label={t({ en: 'Edit {{name}}', fr: 'Modifier {{name}}' }, { name: skill.name })}
              icon={<PencilIcon className="w-3.5 h-3.5" />}
            />
          ) : null}
          <IconAction
            onClick={() => setViewing(skill)}
            label={t({ en: 'View {{name}}', fr: 'Voir {{name}}' }, { name: skill.name })}
            icon={<EyeIcon className="w-3.5 h-3.5" />}
          />
          <Toggle enabled={skill.enabled} onClick={() => void toggleSkill(skill.id, workdir)} label={skill.name} />
        </>
      }
    />
  )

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
      <SkillViewModal skill={viewing} workdir={workdir} onClose={() => setViewing(null)} />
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
        {workspace.map((skill) => renderSkill(skill, !skill.readOnly && !skill.apm))}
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
        {user.map((skill) => renderSkill(skill, !skill.readOnly && !skill.apm))}
      </Group>
      {pluginSkills.length > 0 ? (
        <Group title={t({ en: 'Plugins', fr: 'Plugins' })} count={pluginSkills.length}>
          {pluginSkills.map((skill) => renderSkill(skill, false))}
        </Group>
      ) : null}
      <Group title={t({ en: 'Built-in', fr: 'Intégrées' })} count={builtIn.length}>
        {builtIn.map((skill) => renderSkill(skill, false))}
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
      <AgentsModal isOpen onClose={onClose} projectDir={workdir} embedded />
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
      {Array.from(mcpGroups.entries()).map(([serverName, serverTools]) => (
        <Group key={serverName} title={serverName} count={serverTools.length}>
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
  switch (page) {
    case 'browse':
      return <BrowsePage {...props} />
    case 'plugins':
      return <PluginsPage {...props} />
    case 'canvases':
      return <CanvasesPage {...props} />
    case 'mcp':
      return <McpServersPage {...props} />
    case 'skills':
      return <SkillsPage {...props} />
    case 'instructions':
      return <InstructionsPage {...props} />
    case 'agents':
      return <AgentsPage {...props} />
    case 'hooks':
      return <HooksPage {...props} />
    case 'tools':
      return <ToolsPage {...props} />
    default:
      return null
  }
}
