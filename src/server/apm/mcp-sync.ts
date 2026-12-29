import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ApmScope } from '../../shared/apm.js'
import type { McpManager } from '../mcp/manager.js'
import type { McpServerConfig, McpServerState } from '../mcp/types.js'
import { apmItemKey, normalizeApmId } from '../../shared/apm.js'
import { readApmDisabledSet, readApmResolutionMap, resolutionKey } from './resolve.js'
import { logger } from '../utils/logger.js'
import { getApmScopePaths, parseApmLockfile } from './cli.js'
import { getApmMcpOverrides } from './state.js'
import { ENV_PLACEHOLDER_RE } from '../mcp/placeholders.js'

function expandEnvPlaceholders(value: string): string {
  return value.replace(ENV_PLACEHOLDER_RE, (full, v1, v2) => {
    const key = (v1 || v2) as string
    return process.env[key] ?? full
  })
}

function normalizeStringMap(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string') {
      out[k] = expandEnvPlaceholders(v)
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      out[k] = String(v)
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export function normalizeApmMcpConfig(raw: Record<string, unknown>): McpServerConfig | null {
  const rawType =
    typeof raw['transport'] === 'string' ? raw['transport'] : typeof raw['type'] === 'string' ? raw['type'] : undefined

  const icon =
    typeof raw['icon'] === 'string' && raw['icon'].trim() ? expandEnvPlaceholders(raw['icon'].trim()) : undefined
  const description =
    typeof raw['description'] === 'string' && raw['description'].trim() ? raw['description'].trim() : undefined
  const settings =
    raw['settings'] && typeof raw['settings'] === 'object' && !Array.isArray(raw['settings'])
      ? (raw['settings'] as Record<string, unknown>)
      : undefined
  const extra = {
    ...(icon ? { icon } : {}),
    ...(description ? { description } : {}),
    ...(settings && Object.keys(settings).length > 0 ? { settings } : {}),
  }

  // OpenCode local format: { type: 'local', command: ['npx', '-y', ...], environment: {...} }
  if (rawType === 'local' && Array.isArray(raw['command']) && raw['command'].length > 0) {
    const cmdParts = raw['command'].map(String)
    const env = normalizeStringMap(raw['environment'] ?? raw['env'])
    return {
      transport: 'stdio',
      command: cmdParts[0]!,
      ...(cmdParts.length > 1 ? { args: cmdParts.slice(1) } : {}),
      ...(env ? { env } : {}),
      ...extra,
    }
  }

  const url = typeof raw['url'] === 'string' ? expandEnvPlaceholders(raw['url']) : undefined
  if (rawType === 'http' || rawType === 'streamable-http' || rawType === 'remote' || (!rawType && url)) {
    if (!url) return null
    const headers = normalizeStringMap(raw['headers'])
    return {
      transport: 'http',
      url,
      ...(headers ? { headers } : {}),
      ...extra,
    }
  }

  // Default / stdio
  const command = typeof raw['command'] === 'string' ? raw['command'] : undefined
  if (command) {
    const args = Array.isArray(raw['args']) ? raw['args'].map((a) => expandEnvPlaceholders(String(a))) : undefined
    const env = normalizeStringMap(raw['env'])
    return {
      transport: 'stdio',
      command,
      ...(args && args.length > 0 ? { args } : {}),
      ...(env ? { env } : {}),
      ...extra,
    }
  }

  return null
}

async function readJsonSafe(filePath: string): Promise<Record<string, unknown> | null> {
  try {
    const raw = await readFile(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

async function readRuntimeFallbackMcpConfigs(
  scope: ApmScope,
  allowedNames: Set<string>,
  workdir?: string,
): Promise<Record<string, McpServerConfig>> {
  if (allowedNames.size === 0) return {}

  const candidateFiles: Array<{ path: string; rootKeys: string[] }> = []
  if (scope === 'global') {
    const home = homedir()
    const copilotHome = process.env['COPILOT_HOME']?.trim() || join(home, '.copilot')
    const claudeDir = process.env['CLAUDE_CONFIG_DIR']?.trim()
    const xdgConfig = process.env['XDG_CONFIG_HOME']?.trim()
    const opencodeHome = xdgConfig ? join(xdgConfig, 'opencode') : join(home, '.config', 'opencode')
    candidateFiles.push(
      { path: join(copilotHome, 'mcp-config.json'), rootKeys: ['mcpServers'] },
      { path: claudeDir ? join(claudeDir, '.claude.json') : join(home, '.claude.json'), rootKeys: ['mcpServers'] },
      { path: join(opencodeHome, 'opencode.json'), rootKeys: ['mcp'] },
    )
  } else if (workdir) {
    candidateFiles.push(
      { path: join(workdir, '.openfox', 'mcp.json'), rootKeys: ['mcpServers'] },
      { path: join(workdir, '.mcp.json'), rootKeys: ['mcpServers'] },
      { path: join(workdir, 'opencode.json'), rootKeys: ['mcp'] },
      { path: join(workdir, '.cursor', 'mcp.json'), rootKeys: ['mcpServers'] },
    )
  }

  const out: Record<string, McpServerConfig> = {}
  for (const candidate of candidateFiles) {
    const json = await readJsonSafe(candidate.path)
    if (!json) continue
    for (const rootKey of candidate.rootKeys) {
      const container = json[rootKey]
      if (!container || typeof container !== 'object' || Array.isArray(container)) continue
      const record =
        rootKey === 'mcp' &&
        (container as Record<string, unknown>)['servers'] &&
        typeof (container as Record<string, unknown>)['servers'] === 'object'
          ? ((container as Record<string, unknown>)['servers'] as Record<string, unknown>)
          : (container as Record<string, unknown>)
      for (const [name, rawCfg] of Object.entries(record)) {
        if (!allowedNames.has(name) || out[name]) continue
        if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) continue
        const normalized = normalizeApmMcpConfig(rawCfg as Record<string, unknown>)
        if (normalized) out[name] = normalized
      }
    }
  }
  return out
}

export async function readApmMcpConfigsForScope(
  scope: ApmScope,
  workdir?: string,
): Promise<Map<string, McpServerConfig>> {
  const { lockfilePath } = getApmScopePaths(scope, workdir)
  const lockfile = await parseApmLockfile(lockfilePath)
  const result = new Map<string, McpServerConfig>()
  if (!lockfile) return result

  for (const [name, rawCfg] of Object.entries(lockfile.mcpConfigs)) {
    const normalized = normalizeApmMcpConfig(rawCfg)
    if (normalized) result.set(name, normalized)
  }

  const missingNames = new Set(lockfile.mcpServers.filter((name) => !result.has(name)))
  if (missingNames.size > 0) {
    const fallbacks = await readRuntimeFallbackMcpConfigs(scope, missingNames, workdir)
    for (const [name, cfg] of Object.entries(fallbacks)) {
      result.set(name, cfg)
    }
  }

  return result
}

function configsEqual(a: McpServerConfig, b: McpServerConfig): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

export async function syncApmMcpServers(
  mcpManager: McpManager,
  scope: ApmScope,
  workdir?: string,
): Promise<{ added: string[]; updated: string[]; removed: string[]; changed: boolean }> {
  const desired = await readApmMcpConfigsForScope(scope, workdir)
  const hostWorkdir = scope === 'global' ? undefined : workdir
  const overrides = getApmMcpOverrides(scope, hostWorkdir)
  for (const [name, override] of Object.entries(overrides)) {
    if (desired.has(name)) desired.set(name, override)
  }
  const resolutions = readApmResolutionMap(hostWorkdir)
  const disabled = readApmDisabledSet(hostWorkdir)
  for (const name of Array.from(desired.keys())) {
    if (disabled.has(apmItemKey('mcp', name))) desired.delete(name)
  }
  const added: string[] = []
  const updated: string[] = []
  const removed: string[] = []

  /** Existing user server whose name matches `name` once case/separators are ignored. */
  const findConflictingUserServer = (name: string): McpServerState | undefined => {
    const normalized = normalizeApmId(name)
    if (scope === 'project' && workdir) {
      const scoped = mcpManager
        .getAllProjectServers()
        .find(
          ({ projectWorkdir, state }) =>
            projectWorkdir === workdir && state.source !== 'apm' && normalizeApmId(state.name) === normalized,
        )
      if (scoped) return scoped.state
    }
    return mcpManager
      .getAllServers()
      .find((server) => server.source !== 'apm' && normalizeApmId(server.name) === normalized)
  }

  /** Drop the user's server when the user chose the APM one for this conflict. */
  const releaseConflict = (name: string): void => {
    const userServer = findConflictingUserServer(name)
    if (!userServer) return
    const scoped = scope === 'project' && userServer.projectWorkdir === workdir
    mcpManager.removeServer(userServer.name, scoped ? workdir : undefined)
    removed.push(userServer.name)
  }

  const blockedByUserServer = (name: string): boolean => {
    if (!findConflictingUserServer(name)) return false
    if (resolutions[resolutionKey('mcp', name)] === 'apm') {
      releaseConflict(name)
      return false
    }
    return true
  }

  if (scope === 'global') {
    const currentGlobal = mcpManager.getAllServers()
    const currentByName = new Map(currentGlobal.map((s) => [s.name, s]))

    for (const existing of currentGlobal) {
      if (existing.source === 'apm' && !desired.has(existing.name)) {
        mcpManager.removeServer(existing.name)
        removed.push(existing.name)
      }
    }

    for (const [name, cfg] of desired.entries()) {
      const existing = currentByName.get(name)
      if (existing && existing.source !== 'apm') {
        // Never overwrite user-configured global MCP servers in config.json
        continue
      }
      if (blockedByUserServer(name)) continue
      if (!existing) {
        await mcpManager
          .addServer(name, cfg, { source: 'apm' })
          .catch((err) => logger.warn('Failed to connect global APM MCP server', { name, error: String(err) }))
        added.push(name)
      } else if (!configsEqual(existing.config, cfg)) {
        mcpManager.removeServer(name)
        await mcpManager
          .addServer(name, cfg, { source: 'apm' })
          .catch((err) => logger.warn('Failed to reconnect global APM MCP server', { name, error: String(err) }))
        updated.push(name)
      }
    }
  } else {
    if (!workdir) return { added, updated, removed, changed: false }
    const currentProject = mcpManager
      .getAllProjectServers()
      .filter((item) => item.projectWorkdir === workdir && item.state.source === 'apm')
      .map((item) => item.state)
    const currentByName = new Map(currentProject.map((s) => [s.name, s]))

    for (const existing of currentProject) {
      if (!desired.has(existing.name)) {
        mcpManager.removeServer(existing.name, workdir)
        removed.push(existing.name)
      }
    }

    for (const [name, cfg] of desired.entries()) {
      if (blockedByUserServer(name)) continue
      const existing = currentByName.get(name)
      if (!existing) {
        await mcpManager
          .addServer(name, cfg, { projectWorkdir: workdir, source: 'apm' })
          .catch((err) =>
            logger.warn('Failed to connect project APM MCP server', { name, workdir, error: String(err) }),
          )
        added.push(name)
      } else if (!configsEqual(existing.config, cfg)) {
        // Reconnecting through the manager would collide with the existing bucket
        // entry, so drop it first; the user-owned entries (source 'config') are
        // never part of currentByName and stay untouched.
        mcpManager.removeServer(name, workdir)
        await mcpManager
          .addServer(name, cfg, { projectWorkdir: workdir, source: 'apm' })
          .catch((err) =>
            logger.warn('Failed to reconnect project APM MCP server', { name, workdir, error: String(err) }),
          )
        updated.push(name)
      }
    }
  }

  return {
    added,
    updated,
    removed,
    changed: added.length > 0 || updated.length > 0 || removed.length > 0,
  }
}
