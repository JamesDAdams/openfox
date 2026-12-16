/** Disk usage breakdown for the OpenFox data directory (Advanced settings). */

export type StorageEntryKey =
  | 'conversations'
  | 'database'
  | 'backups'
  | 'workspaces'
  | 'plugins'
  | 'config'
  | 'agents'
  | 'skills'
  | 'commands'
  | 'workflows'
  | 'marketplace'
  | 'other'

export interface StorageBreakdownEntry {
  key: StorageEntryKey
  /** English label, for non-UI consumers (CLI, logs). The web UI translates by `key`. */
  label: string
  bytes: number
}

export interface ConversationsStorage {
  bytes: number
  count: number
  tables: {
    events: number
    snapshotMessages: number
    sessionPrompts: number
  }
}

/** Disk usage of a single installed plugin directory. */
export interface PluginStorageEntry {
  name: string
  bytes: number
}

export interface StorageUsage {
  totalBytes: number
  rootDir: string
  breakdown: StorageBreakdownEntry[]
  conversations: ConversationsStorage
  /** Per-plugin sizes, largest first, for the `plugins` bucket detail. */
  plugins: PluginStorageEntry[]
}

/** Minimum retention accepted by the prune API — a request below it is refused. */
export const STORAGE_PRUNE_MIN_RETENTION_DAYS = 7

/** Request header carrying the caller's own session id, protected from pruning. */
export const PRUNE_CALLER_SESSION_HEADER = 'x-openfox-session-id'

export interface StoragePruneResult {
  deleted: number
  freedBytes: number
  /** Sessions old enough to prune but kept because they are protected/active. */
  keptSessionIds: string[]
  /** Ids actually deleted, for audit. */
  deletedSessionIds: string[]
  /** Backup created before any deletion; null when no backup could be taken. */
  backupId: string | null
  /** True when the disk-space reclaim (VACUUM) was scheduled after the response. */
  vacuumScheduled: boolean
}
