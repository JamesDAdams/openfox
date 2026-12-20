import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { McpManager } from './manager.js'
import type { McpServerConfig } from './types.js'
import { normalizeApmMcpConfig } from '../apm/mcp-sync.js'
import { getApmScopePaths, parseApmLockfile } from '../apm/cli.js'
import { logger } from '../utils/logger.js'

/** Project-local MCP config file: `<workdir>/.openfox/mcp.json`. */
export const PROJECT_MCP_CONFIG_REL = join('.openfox', 'mcp.json')

export function getProjectMcpConfigPath(workdir: string): string {
  return join(workdir, PROJECT_MCP_CONFIG_REL)
}

async function readProjectMcpConfigDocument(workdir: string): Promise<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(await readFile(getProjectMcpConfigPath(workdir), 'utf-8')) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function rawServersFromDocument(doc: Record<string, unknown>): Record<string, unknown> {
  const raw = doc['mcpServers']
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {}
}

/**
 * Normalize a `.openfox/mcp.json` entry. Starts from the shared APM-compatible
 * normalizer (stdio/http detection) and keeps the OpenFox-only fields it
 * doesn't know about (timeout, disabled, disabledTools, cachedTools, oauth).
 */
function normalizeProjectMcpConfig(raw: Record<string, unknown>): McpServerConfig | null {
  const base = normalizeApmMcpConfig(raw)
  if (!base) return null
  const out: McpServerConfig = { ...base }
  if (typeof raw['timeout'] === 'number' && Number.isFinite(raw['timeout']) && raw['timeout'] > 0) {
    out.timeout = raw['timeout']
  }
  if (typeof raw['disabled'] === 'boolean') out.disabled = raw['disabled']
  if (Array.isArray(raw['disabledTools'])) {
    const disabledTools = raw['disabledTools'].filter((t): t is string => typeof t === 'string')
    if (disabledTools.length > 0) out.disabledTools = disabledTools
  }
  if (Array.isArray(raw['cachedTools'])) {
    out.cachedTools = raw['cachedTools'] as NonNullable<McpServerConfig['cachedTools']>
  }
  if (typeof raw['oauth'] === 'boolean') out.oauth = raw['oauth']
  if (typeof raw['oauthClientName'] === 'string' && raw['oauthClientName'].trim()) {
    out.oauthClientName = raw['oauthClientName'].trim()
  }
  return out
}

/** Normalized user-defined MCP servers from `<workdir>/.openfox/mcp.json`. */
export async function readProjectMcpServers(workdir: string): Promise<Record<string, McpServerConfig>> {
  const raw = rawServersFromDocument(await readProjectMcpConfigDocument(workdir))
  const out: Record<string, McpServerConfig> = {}
  for (const [name, cfg] of Object.entries(raw)) {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue
    const normalized = normalizeProjectMcpConfig(cfg as Record<string, unknown>)
    if (normalized) out[name] = normalized
  }
  return out
}

function serializeServerConfig(config: McpServerConfig): Record<string, unknown> {
  const { transport, ...rest } = config
  return { type: transport, ...rest }
}

async function writeProjectMcpServersRaw(workdir: string, servers: Record<string, unknown>): Promise<void> {
  const doc = await readProjectMcpConfigDocument(workdir)
  const path = getProjectMcpConfigPath(workdir)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify({ ...doc, mcpServers: servers }, null, 2)}\n`, 'utf-8')
}

/** Add, update, or remove (null) one server in `<workdir>/.openfox/mcp.json`, preserving other entries. */
export async function setProjectMcpServerInFile(
  workdir: string,
  name: string,
  config: McpServerConfig | null,
): Promise<void> {
  const servers = rawServersFromDocument(await readProjectMcpConfigDocument(workdir))
  if (config) servers[name] = serializeServerConfig(config)
  else delete servers[name]
  await writeProjectMcpServersRaw(workdir, servers)
}

function configsEqual(a: McpServerConfig, b: McpServerConfig): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Reconcile the project-scoped user MCP servers declared in
 * `<workdir>/.openfox/mcp.json` with the manager. APM-managed names (declared
 * in the APM lockfile) are skipped: the APM sync owns them.
 */
export async function syncProjectMcpServers(
  mcpManager: McpManager,
  workdir: string,
): Promise<{ added: string[]; updated: string[]; removed: string[]; changed: boolean }> {
  const added: string[] = []
  const updated: string[] = []
  const removed: string[] = []
  if (!workdir?.trim()) return { added, updated, removed, changed: false }

  const desired = await readProjectMcpServers(workdir)

  const { lockfilePath } = getApmScopePaths('project', workdir)
  const lockfile = await parseApmLockfile(lockfilePath)
  const apmNames = new Set([...(lockfile?.mcpServers ?? []), ...Object.keys(lockfile?.mcpConfigs ?? {})])
  for (const name of apmNames) delete desired[name]

  const current = mcpManager
    .getAllProjectServers()
    .filter(({ projectWorkdir, state }) => projectWorkdir === workdir && state.source !== 'apm')
    .map(({ state }) => state)

  for (const existing of current) {
    if (!(existing.name in desired)) {
      mcpManager.removeServer(existing.name, workdir)
      removed.push(existing.name)
    }
  }

  for (const [name, cfg] of Object.entries(desired)) {
    const existing = mcpManager.getServer(name, workdir)
    if (existing && existing.projectWorkdir === workdir && existing.source !== 'apm') {
      if (configsEqual(existing.config, cfg)) continue
      mcpManager.removeServer(name, workdir)
      await mcpManager
        .addServer(name, cfg, { projectWorkdir: workdir, source: 'config' })
        .catch((err) => logger.warn('Failed to reconnect project MCP server', { name, workdir, error: String(err) }))
      updated.push(name)
      continue
    }
    if (existing && existing.source === 'apm') continue
    await mcpManager
      .addServer(name, cfg, { projectWorkdir: workdir, source: 'config' })
      .catch((err) => logger.warn('Failed to connect project MCP server', { name, workdir, error: String(err) }))
    added.push(name)
  }

  return { added, updated, removed, changed: added.length > 0 || updated.length > 0 || removed.length > 0 }
}
