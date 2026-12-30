export type ApmScope = 'global' | 'project'

export type ApmOutdatedStatus = 'up-to-date' | 'outdated' | 'unknown' | 'skipped'

export type ApmItemKind = 'skill' | 'agent' | 'workflow' | 'command' | 'script' | 'mcp'

export type ApmResolution = 'apm' | 'existing'

export const APM_CHECK_INTERVAL_MS = 3_600_000

/** Case/separator-insensitive ID used to detect conflicts (e.g. "Jira" ≈ "jira"). */
export function normalizeApmId(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/** Stable key for one APM item, shared by per-item resolutions and disable flags. */
export function apmItemKey(kind: ApmItemKind, id: string): string {
  return `${kind}.${normalizeApmId(id)}`
}

export interface ApmConflict {
  kind: ApmItemKind
  normalizedId: string
  apmId: string
  existingId: string
  existingName?: string | undefined
  existingSource?: string | undefined
  resolution?: ApmResolution | undefined
}

export interface ApmMcpSummary {
  name: string
  transport: string
  command?: string | undefined
  url?: string | undefined
  provenance?: string | undefined
}

export interface ApmDependencyItem {
  ref: string
  repoUrl: string
  name?: string | undefined
  version?: string | undefined
  resolvedRef?: string | undefined
  resolvedCommit?: string | undefined
  packageType?: string | undefined
  skills: string[]
  agents: string[]
  workflows: string[]
  commands: string[]
  scripts: string[]
  mcpServers: string[]
  deployedFiles: string[]
  status?: ApmOutdatedStatus | undefined
  latestRef?: string | undefined
  updateAvailable?: boolean | undefined
  conflicts?: ApmConflict[] | undefined
  /** `apmItemKey` values the user disabled for this package. */
  disabled?: string[] | undefined
}

export interface ApmStatus {
  available: boolean
  cliVersion?: string | undefined
  cliPath?: string | undefined
  scope: ApmScope
  workdir?: string | undefined
  manifestPath: string
  lockfilePath: string
  autoUpdate: boolean
  lastCheckedAt?: string | undefined
  lastUpdatedAt?: string | undefined
  checkIntervalMs: number
  dependencies: ApmDependencyItem[]
  skills: string[]
  agents: string[]
  workflows: string[]
  commands: string[]
  scripts: string[]
  mcpServers: ApmMcpSummary[]
  outdatedCount: number
  error?: string | undefined
}

export interface ApmChangedPayload {
  scope: ApmScope
  workdir?: string | undefined
  status: ApmStatus
}
