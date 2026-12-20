import type { ApmItemKind, ApmOutdatedStatus, ApmResolution, ApmScope } from '../../shared/apm.js'
import type { McpServerConfig } from '../mcp/types.js'
import { normalizeApmId } from '../../shared/apm.js'
import { getAllSettings, getSetting, setSetting, SETTINGS_KEYS } from '../db/settings.js'
import { getProjectByWorkdir } from '../db/projects.js'

export interface CachedOutdatedEntry {
  packageKey: string
  status: ApmOutdatedStatus
  current?: string | undefined
  latest?: string | undefined
}

export interface ApmOutdatedCache {
  checkedAt: string
  packages: CachedOutdatedEntry[]
  outdatedCount: number
  error?: string | undefined
}

const outdatedCache = new Map<string, ApmOutdatedCache>()

function safeGetSetting(key: string): string | null {
  try {
    return getSetting(key)
  } catch {
    return null
  }
}

function safeSetSetting(key: string, value: string): void {
  try {
    setSetting(key, value)
  } catch {
    // Database may be uninitialized in unit tests; in-memory cache still works.
  }
}

export function scopeCacheKey(scope: ApmScope, workdir?: string): string {
  return scope === 'global' ? 'global' : `project:${workdir ?? ''}`
}

function resolveProjectSettingPrefix(workdir?: string): string {
  if (!workdir) return 'apm.project.unknown'
  let id: string | undefined
  try {
    id = getProjectByWorkdir(workdir)?.id
  } catch {
    id = undefined
  }
  return `apm.project.${id ?? Buffer.from(workdir).toString('base64url')}`
}

export function getApmAutoUpdate(scope: ApmScope, workdir?: string): boolean {
  if (scope === 'global') {
    return safeGetSetting(SETTINGS_KEYS.APM_GLOBAL_AUTO_UPDATE) === 'true'
  }
  return safeGetSetting(`${resolveProjectSettingPrefix(workdir)}.autoUpdate`) === 'true'
}

export function setApmAutoUpdate(scope: ApmScope, enabled: boolean, workdir?: string): void {
  const value = enabled ? 'true' : 'false'
  if (scope === 'global') {
    safeSetSetting(SETTINGS_KEYS.APM_GLOBAL_AUTO_UPDATE, value)
    return
  }
  safeSetSetting(`${resolveProjectSettingPrefix(workdir)}.autoUpdate`, value)
}

export function getApmTimestamps(
  scope: ApmScope,
  workdir?: string,
): { lastCheckedAt?: string | undefined; lastUpdatedAt?: string | undefined } {
  const checkedKey =
    scope === 'global'
      ? SETTINGS_KEYS.APM_GLOBAL_LAST_CHECK_AT
      : `${resolveProjectSettingPrefix(workdir)}.lastCheckedAt`
  const updatedKey =
    scope === 'global'
      ? SETTINGS_KEYS.APM_GLOBAL_LAST_UPDATE_AT
      : `${resolveProjectSettingPrefix(workdir)}.lastUpdatedAt`
  const lastCheckedAt = safeGetSetting(checkedKey) || undefined
  const lastUpdatedAt = safeGetSetting(updatedKey) || undefined
  return {
    ...(lastCheckedAt ? { lastCheckedAt } : {}),
    ...(lastUpdatedAt ? { lastUpdatedAt } : {}),
  }
}

export function setApmLastCheckedAt(scope: ApmScope, iso: string, workdir?: string): void {
  const key =
    scope === 'global'
      ? SETTINGS_KEYS.APM_GLOBAL_LAST_CHECK_AT
      : `${resolveProjectSettingPrefix(workdir)}.lastCheckedAt`
  safeSetSetting(key, iso)
}

export function setApmLastUpdatedAt(scope: ApmScope, iso: string, workdir?: string): void {
  const key =
    scope === 'global'
      ? SETTINGS_KEYS.APM_GLOBAL_LAST_UPDATE_AT
      : `${resolveProjectSettingPrefix(workdir)}.lastUpdatedAt`
  safeSetSetting(key, iso)
}

export function getCachedOutdated(scope: ApmScope, workdir?: string): ApmOutdatedCache | undefined {
  return outdatedCache.get(scopeCacheKey(scope, workdir))
}

export function setCachedOutdated(scope: ApmScope, cache: ApmOutdatedCache, workdir?: string): void {
  outdatedCache.set(scopeCacheKey(scope, workdir), cache)
}

export function clearCachedOutdated(scope: ApmScope, workdir?: string): void {
  outdatedCache.delete(scopeCacheKey(scope, workdir))
}

function resolutionPrefix(scope: ApmScope, workdir?: string): string {
  if (scope === 'global') return 'apm.global.resolve'
  return `${resolveProjectSettingPrefix(workdir)}.resolve`
}

function disabledSettingKey(scope: ApmScope, workdir?: string): string {
  if (scope === 'global') return 'apm.global.disabled'
  return `${resolveProjectSettingPrefix(workdir)}.disabled`
}

function mcpOverrideSettingKey(scope: ApmScope, workdir?: string): string {
  if (scope === 'global') return 'apm.global.mcpConfigs'
  return `${resolveProjectSettingPrefix(workdir)}.mcpConfigs`
}

/** User-edited configs for APM-provided MCP servers, keyed by server name. */
export function getApmMcpOverrides(scope: ApmScope, workdir?: string): Record<string, McpServerConfig> {
  const raw = safeGetSetting(mcpOverrideSettingKey(scope, workdir))
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, McpServerConfig>)
      : {}
  } catch {
    return {}
  }
}

/** Store an edited config for an APM MCP server (null clears the override). */
export function setApmMcpOverride(
  scope: ApmScope,
  name: string,
  config: McpServerConfig | null,
  workdir?: string,
): void {
  const overrides = getApmMcpOverrides(scope, workdir)
  if (config) overrides[name] = config
  else delete overrides[name]
  safeSetSetting(mcpOverrideSettingKey(scope, workdir), JSON.stringify(overrides))
}

/** `apmItemKey` values the user disabled for an APM scope. */
export function listApmDisabled(scope: ApmScope, workdir?: string): string[] {
  const raw = safeGetSetting(disabledSettingKey(scope, workdir))
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

export function setApmItemDisabled(
  scope: ApmScope,
  kind: ApmItemKind,
  id: string,
  disabled: boolean,
  workdir?: string,
): void {
  const key = `${kind}.${normalizeApmId(id)}`
  const current = new Set(listApmDisabled(scope, workdir))
  if (disabled) current.add(key)
  else current.delete(key)
  safeSetSetting(disabledSettingKey(scope, workdir), JSON.stringify(Array.from(current).sort()))
}

/** Stored conflict choice for an APM item, keyed by kind + normalized ID. */
export function getApmResolution(
  scope: ApmScope,
  kind: ApmItemKind,
  id: string,
  workdir?: string,
): ApmResolution | undefined {
  const key = `${resolutionPrefix(scope, workdir)}.${kind}.${normalizeApmId(id)}`
  const value = safeGetSetting(key)
  return value === 'apm' || value === 'existing' ? value : undefined
}

export function setApmResolution(
  scope: ApmScope,
  kind: ApmItemKind,
  id: string,
  resolution: ApmResolution | null,
  workdir?: string,
): void {
  const key = `${resolutionPrefix(scope, workdir)}.${kind}.${normalizeApmId(id)}`
  safeSetSetting(key, resolution ?? '')
}

export function listApmResolutions(scope: ApmScope, workdir?: string): Record<string, ApmResolution> {
  const prefix = `${resolutionPrefix(scope, workdir)}.`
  const out: Record<string, ApmResolution> = {}
  let all: Record<string, string>
  try {
    all = getAllSettings()
  } catch {
    return out
  }
  for (const [key, value] of Object.entries(all)) {
    if (!key.startsWith(prefix)) continue
    if (value !== 'apm' && value !== 'existing') continue
    out[key.slice(prefix.length)] = value
  }
  return out
}
