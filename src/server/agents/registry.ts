/**
 * Agent Registry
 *
 * Discovers, loads, and manages agent definitions from .agent.md files.
 * Defaults are loaded from bundled defaults/ and are never copied to user config.
 * User items override defaults by ID.
 */

import { readdir, readFile, writeFile, mkdir, access, unlink } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { constants } from 'node:fs'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import matter from 'gray-matter'
import type { AgentDefinition, AgentMetadata } from './types.js'
import { saveItemToDir } from '../shared/item-loader.js'
import { logger } from '../utils/logger.js'
import { getRuntimeConfig } from '../runtime-config.js'
import { getGlobalConfigDir } from '../../cli/paths.js'
import { getSetting, SETTINGS_KEYS } from '../db/settings.js'
import { getProjectDefaultAgent } from '../db/projects.js'
import { readApmDeployedScope, type ApmDeployedScope } from '../apm/deployed.js'
import { readApmDisabledSet, readApmResolutionMap, resolveApmItems } from '../apm/resolve.js'

const __bundleDir = dirname(fileURLToPath(import.meta.url))
const DEFAULTS_DIR = join(__bundleDir, 'defaults')
const DEFAULTS_DIR_ALT = join(__bundleDir, 'agent-defaults')
const AGENT_EXTENSION = '.agent.md'

function getAgentsDir(configDir: string): string {
  return join(configDir, 'agents')
}

function getProjectAgentsDir(projectDir: string): string {
  return join(projectDir, '.openfox', 'agents')
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.R_OK)
    return true
  } catch {
    return false
  }
}

/** Narrow the front-matter `config` map to the scalar values it may hold. */
function isAgentConfig(value: unknown): value is Record<string, string | number | boolean> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.values(value as Record<string, unknown>).every(
    (entry) => typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean',
  )
}

const DEFAULT_EXTERNAL_TOOLS = [
  'read_file',
  'write_file',
  'edit_file',
  'run_command',
  'web_fetch',
  'web_search',
  'load_skill',
]

const EXTERNAL_TOOL_ALIASES: Record<string, string> = {
  read: 'read_file',
  read_file: 'read_file',
  grep: 'read_file',
  glob: 'read_file',
  ls: 'read_file',
  list_dir: 'read_file',
  grep_search: 'read_file',
  write: 'write_file',
  write_file: 'write_file',
  edit: 'edit_file',
  multiedit: 'edit_file',
  edit_file: 'edit_file',
  bash: 'run_command',
  shell: 'run_command',
  execute_bash: 'run_command',
  run_command: 'run_command',
  webfetch: 'web_fetch',
  read_url_content: 'web_fetch',
  web_fetch: 'web_fetch',
  web: 'web_fetch',
  websearch: 'web_search',
  search_web: 'web_search',
  web_search: 'web_search',
  task: 'call_sub_agent',
  subagent: 'call_sub_agent',
  invoke_subagent: 'call_sub_agent',
  invoke_sub_agent: 'call_sub_agent',
  call_sub_agent: 'call_sub_agent',
}

function mapExternalTools(rawTools: unknown, isSubagent: boolean): string[] {
  const names: string[] = []
  if (Array.isArray(rawTools)) {
    for (const item of rawTools) {
      if (typeof item === 'string' && item.trim()) names.push(item.trim())
    }
  } else if (rawTools && typeof rawTools === 'object') {
    for (const [key, enabled] of Object.entries(rawTools as Record<string, unknown>)) {
      if (enabled === true && key.trim()) names.push(key.trim())
    }
  } else if (typeof rawTools === 'string') {
    for (const part of rawTools.split(/[,\s]+/)) {
      if (part.trim()) names.push(part.trim())
    }
  }

  if (names.length === 0 || names.includes('*')) {
    return isSubagent ? [...DEFAULT_EXTERNAL_TOOLS] : [...DEFAULT_EXTERNAL_TOOLS, 'call_sub_agent']
  }

  const mapped = new Set<string>()
  for (const name of names) {
    const alias = EXTERNAL_TOOL_ALIASES[name.toLowerCase()]
    mapped.add(alias ?? name)
  }
  return Array.from(mapped)
}

function parseAgentFile(raw: string, filename: string, options?: { external?: boolean }): AgentDefinition | undefined {
  const { data, content } = matter(raw)
  const meta = data as Record<string, unknown>
  const stem = filename.replace(/\.(?:agent\.)?md$/i, '')

  // APM-deployed agents carry `name` but no `id`: fall back to the name (or
  // filename) so a relocated APM agent still loads from `.openfox/agents/`.
  const rawId = meta['id'] ?? meta['name'] ?? (options?.external ? stem : undefined)
  const id = typeof rawId === 'string' ? rawId.trim() : ''
  const prompt = content.trim()
  if (!id || !prompt) {
    logger.warn('Skipping invalid agent file', { filename })
    return undefined
  }

  const subagent = meta['subagent'] === true || (options?.external === true && meta['mode'] === 'subagent')
  const allowedTools = Array.isArray(meta['allowedTools'])
    ? meta['allowedTools'].map(String)
    : options?.external || meta['tools'] !== undefined
      ? mapExternalTools(meta['tools'], subagent)
      : []

  const metadata: AgentMetadata = {
    id,
    name: String(meta['name'] ?? id),
    description: String(meta['description'] ?? ''),
    subagent,
    allowedTools,
    ...(typeof meta['color'] === 'string' ? { color: meta['color'] } : {}),
    ...(Array.isArray(meta['results']) ? { results: meta['results'].map(String) } : {}),
    ...(typeof meta['type'] === 'string' && meta['type'] ? { type: meta['type'] } : {}),
    ...(isAgentConfig(meta['config']) ? { config: meta['config'] } : {}),
    ...(Array.isArray(meta['autoSkills']) ? { autoSkills: meta['autoSkills'].map(String) } : {}),
  }

  return { metadata, prompt }
}

async function loadAgentsFromDir(
  dir: string,
  options?: { extension?: string; external?: boolean },
): Promise<AgentDefinition[]> {
  if (!(await pathExists(dir))) {
    return []
  }

  const ext = options?.extension ?? AGENT_EXTENSION
  let files: string[]
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(ext))
  } catch {
    return []
  }

  const agents: AgentDefinition[] = []
  for (const file of files) {
    try {
      const filePath = join(dir, file)
      const raw = await readFile(filePath, 'utf-8')
      const agent = parseAgentFile(raw, file, { ...(options?.external ? { external: true } : {}) })
      if (agent) {
        agents.push({ ...agent, sourcePath: filePath })
      }
    } catch (err) {
      logger.warn('Failed to parse agent file', { file, error: err instanceof Error ? err.message : String(err) })
    }
  }

  return agents
}

export async function loadDefaultAgents(): Promise<AgentDefinition[]> {
  const agents = await loadAgentsFromDir(DEFAULTS_DIR)
  if (agents.length > 0) return agents
  return loadAgentsFromDir(DEFAULTS_DIR_ALT)
}

function resolveUserExternalAgentDirs(homeDir?: string): Array<{ dir: string; extension: string }> {
  if (!homeDir && (process.env['VITEST'] || process.env['OPENFOX_TEST_DIR'])) {
    return []
  }
  const home = homeDir ?? homedir()
  const copilotHome = process.env['COPILOT_HOME']?.trim() || join(home, '.copilot')
  const claudeHome = process.env['CLAUDE_CONFIG_DIR']?.trim() || join(home, '.claude')
  const xdgConfig = process.env['XDG_CONFIG_HOME']?.trim()
  const opencodeHome = xdgConfig ? join(xdgConfig, 'opencode') : join(home, '.config', 'opencode')
  return [
    { dir: join(copilotHome, 'agents'), extension: '.agent.md' },
    { dir: join(claudeHome, 'agents'), extension: '.md' },
    { dir: join(opencodeHome, 'agents'), extension: '.md' },
  ]
}

export async function loadUserAgents(configDir: string, options?: { homeDir?: string }): Promise<AgentDefinition[]> {
  const externalDirs = resolveUserExternalAgentDirs(options?.homeDir)
  const groups = await Promise.all([
    ...externalDirs.map((entry) => loadAgentsFromDir(entry.dir, { extension: entry.extension, external: true })),
    loadAgentsFromDir(getAgentsDir(configDir)),
  ])
  const deployed = await readApmDeployedScope({ homeDir: options?.homeDir })
  return resolveApmAgents(groups.flat(), deployed)
}

export async function loadProjectAgents(projectDir: string): Promise<AgentDefinition[]> {
  const groups = await Promise.all([
    loadAgentsFromDir(join(projectDir, '.github', 'agents'), { extension: '.agent.md', external: true }),
    loadAgentsFromDir(join(projectDir, '.claude', 'agents'), { extension: '.md', external: true }),
    loadAgentsFromDir(join(projectDir, '.opencode', 'agents'), { extension: '.md', external: true }),
    loadAgentsFromDir(join(projectDir, '.cursor', 'agents'), { extension: '.md', external: true }),
    loadAgentsFromDir(getProjectAgentsDir(projectDir)),
  ])
  const deployed = await readApmDeployedScope({ workdir: projectDir })
  return resolveApmAgents(groups.flat(), deployed, projectDir)
}

export async function loadAllAgents(
  configDir: string,
  projectDir?: string,
  options?: { homeDir?: string },
): Promise<AgentDefinition[]> {
  const [defaultAgents, userAgents, projectAgents] = await Promise.all([
    loadDefaultAgents(),
    loadUserAgents(configDir, options),
    projectDir ? loadProjectAgents(projectDir) : Promise.resolve([]),
  ])
  const deployed = await readApmDeployedScope({ workdir: projectDir, homeDir: options?.homeDir })
  return resolveApmAgents([...defaultAgents, ...userAgents, ...projectAgents], deployed, projectDir)
}

/** Tag APM agents and keep one side of every ID conflict. */
function resolveApmAgents(
  agents: AgentDefinition[],
  deployed: ApmDeployedScope,
  projectDir?: string,
): AgentDefinition[] {
  return resolveApmItems(
    agents,
    'agent',
    deployed,
    readApmResolutionMap(projectDir),
    (agent) => ({ id: agent.metadata.id, path: agent.sourcePath }),
    (agent, apm) => (apm ? { ...agent, metadata: { ...agent.metadata, apm: true } } : agent),
    readApmDisabledSet(projectDir),
  )
}

export async function saveAgentToProject(projectDir: string, agent: AgentDefinition): Promise<void> {
  await saveItemToDir(getProjectAgentsDir(projectDir), agent, AGENT_EXTENSION, serializeAgent)
}

/** Serialize agent frontmatter without the derived `apm` flag (set on load only) or empty `autoSkills`. */
function serializeAgent(a: AgentDefinition): string {
  const { apm: _apm, autoSkills, ...rest } = a.metadata
  const metadata = autoSkills && autoSkills.length > 0 ? { ...rest, autoSkills } : rest
  return matter.stringify(a.prompt, metadata)
}

export async function deleteProjectAgent(
  projectDir: string,
  agentId: string,
): Promise<{ success: boolean; reason?: string }> {
  const agentsDir = getProjectAgentsDir(projectDir)
  const paths = getAgentFilePaths(agentsDir, agentId)
  for (const filePath of paths) {
    try {
      await unlink(filePath)
      return { success: true }
    } catch {
      continue
    }
  }
  return { success: false }
}

export async function loadAllAgentsDefault(projectDir?: string): Promise<AgentDefinition[]> {
  try {
    const config = getRuntimeConfig()
    const configDir = getGlobalConfigDir(config.mode ?? 'production')
    return await loadAllAgents(configDir, projectDir ?? config.workdir)
  } catch {
    return loadDefaultAgents()
  }
}

export async function getDefaultAgentIds(): Promise<string[]> {
  for (const dir of [DEFAULTS_DIR, DEFAULTS_DIR_ALT]) {
    try {
      const files = (await readdir(dir)).filter((f) => f.endsWith(AGENT_EXTENSION))
      return files.map((f) => f.replace(AGENT_EXTENSION, ''))
    } catch {
      /* try next */
    }
  }
  return []
}

export async function getDefaultAgentContent(agentId: string): Promise<AgentDefinition | null> {
  const defaults = await loadDefaultAgents()
  return defaults.find((a) => a.metadata.id === agentId) ?? null
}

export async function isDefaultAgent(agentId: string): Promise<boolean> {
  const defaultIds = await getDefaultAgentIds()
  return defaultIds.includes(agentId)
}

function getAgentFilePaths(agentsDir: string, agentId: string): string[] {
  const hyphenated = agentId.replace(/_/g, '-')
  return [join(agentsDir, `${agentId}${AGENT_EXTENSION}`), join(agentsDir, `${hyphenated}${AGENT_EXTENSION}`)]
}

export function findAgentById(agentId: string, agents: AgentDefinition[]): AgentDefinition | undefined {
  return agents.find((a) => a.metadata.id === agentId)
}

export function getSubAgents(agents: AgentDefinition[]): AgentDefinition[] {
  return agents.filter((a) => a.metadata.subagent)
}

export function getTopLevelAgents(agents: AgentDefinition[]): AgentDefinition[] {
  return agents.filter((a) => !a.metadata.subagent)
}

export async function agentExists(configDir: string, agentId: string, projectDir?: string): Promise<boolean> {
  const agentsDir = getAgentsDir(configDir)
  const paths = getAgentFilePaths(agentsDir, agentId)
  for (const filePath of paths) {
    if (await pathExists(filePath)) {
      return true
    }
  }
  if (projectDir) {
    const projectPaths = getAgentFilePaths(getProjectAgentsDir(projectDir), agentId)
    for (const filePath of projectPaths) {
      if (await pathExists(filePath)) {
        return true
      }
    }
  }
  return false
}

export async function saveAgent(configDir: string, agent: AgentDefinition): Promise<void> {
  const agentsDir = getAgentsDir(configDir)
  if (!(await pathExists(agentsDir))) {
    await mkdir(agentsDir, { recursive: true })
  }
  const filePath = join(agentsDir, `${agent.metadata.id}${AGENT_EXTENSION}`)
  const content = serializeAgent(agent)
  await writeFile(filePath, content, 'utf-8')
}

export async function deleteAgent(configDir: string, agentId: string): Promise<{ success: boolean; reason?: string }> {
  const isDefault = await isDefaultAgent(agentId)
  if (isDefault) {
    return { success: false, reason: 'Cannot delete built-in defaults' }
  }
  const agentsDir = getAgentsDir(configDir)
  const paths = getAgentFilePaths(agentsDir, agentId)
  for (const filePath of paths) {
    try {
      await unlink(filePath)
      return { success: true }
    } catch {
      continue
    }
  }
  return { success: false }
}

export async function getOverrideAgentIds(configDir: string, projectDir?: string): Promise<string[]> {
  const [defaultIds, userAgents, projectAgents] = await Promise.all([
    getDefaultAgentIds(),
    loadUserAgents(configDir),
    projectDir ? loadProjectAgents(projectDir) : [],
  ])
  const userOverrides = userAgents.map((agent) => agent.metadata.id).filter((id) => defaultIds.includes(id))
  const projectOverrides = projectAgents.map((agent) => agent.metadata.id).filter((id) => defaultIds.includes(id))
  return [...userOverrides, ...projectOverrides]
}

/**
 * Resolve the default agent ID for new sessions.
 *
 * Resolution chain:
 * 1. Project default (`projects.default_agent`) — project-scoped override via project settings
 * 2. DB setting (`agent.defaultAgent`) — global runtime override via settings UI
 * 3. Global config file (`defaultAgent`) / environment variable (`OPENFOX_DEFAULT_AGENT`) —
 *    persistent config, with the env var folded in at config load time
 * 4. Fallback to `'planner'`
 */
export function resolveDefaultAgentId(projectId?: string): string {
  // 1. Check project-scoped default first (project settings UI)
  if (projectId) {
    try {
      const projectDefault = getProjectDefaultAgent(projectId)
      if (projectDefault && projectDefault.trim().length > 0) {
        return projectDefault.trim()
      }
    } catch (err) {
      logger.debug('Failed to read project defaultAgent from DB', {
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  // 2. Check DB setting (global runtime override from settings UI)
  try {
    const dbSetting = getSetting(SETTINGS_KEYS.DEFAULT_AGENT)
    if (dbSetting && dbSetting.trim().length > 0) {
      return dbSetting.trim()
    }
  } catch (err) {
    logger.debug('Failed to read defaultAgent from DB settings', {
      error: err instanceof Error ? err.message : String(err),
    })
  }

  // 3. Check runtime config (from config file or env var)
  try {
    const config = getRuntimeConfig()
    if (config.defaultAgent && config.defaultAgent.trim().length > 0) {
      return config.defaultAgent.trim()
    }
  } catch {
    // Config might not be loaded yet
  }

  // 4. Fallback to 'planner'
  return 'planner'
}
