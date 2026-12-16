import { lstat, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import Database from 'better-sqlite3'
import { getGlobalDataDir } from '../../cli/paths.js'
import type { Mode } from '../../cli/main.js'
import type {
  ConversationsStorage,
  PluginStorageEntry,
  StorageBreakdownEntry,
  StorageEntryKey,
  StoragePruneResult,
  StorageUsage,
} from '../../shared/storage.js'

const DB_FILE_NAMES = ['sessions.db', 'sessions.db-wal', 'sessions.db-shm']

const CONFIG_FILE_NAMES = ['config.json', 'auth.json', 'auth.key', 'mcp.json', 'mcp-auth.json']

const KNOWN_DIRS: Record<string, StorageEntryKey> = {
  backups: 'backups',
  workspaces: 'workspaces',
  plugins: 'plugins',
  'marketplace-installed': 'marketplace',
  agents: 'agents',
  skills: 'skills',
  commands: 'commands',
  workflows: 'workflows',
}

const BREAKDOWN_ORDER: StorageEntryKey[] = [
  'conversations',
  'database',
  'backups',
  'workspaces',
  'plugins',
  'config',
  'agents',
  'skills',
  'commands',
  'workflows',
  'marketplace',
  'other',
]

const BREAKDOWN_LABELS: Record<StorageEntryKey, string> = {
  conversations: 'Conversations',
  database: 'Database (other data)',
  backups: 'Backups',
  workspaces: 'Workspaces',
  plugins: 'Plugins',
  config: 'Configuration',
  agents: 'Agents',
  skills: 'Skills',
  commands: 'Commands',
  workflows: 'Workflows',
  marketplace: 'Marketplace',
  other: 'Other',
}

export const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Per-plugin byte sizes inside `<dataDir>/plugins`, largest first. Entries that
 * are absent or unreadable contribute nothing (missing plugins dir → []).
 */
export async function measurePlugins(rootDir: string): Promise<PluginStorageEntry[]> {
  const pluginsDir = join(rootDir, 'plugins')
  let names: string[]
  try {
    names = await readdir(pluginsDir)
  } catch {
    return []
  }

  const entries: PluginStorageEntry[] = []
  for (const name of names) {
    const bytes = await measurePath(join(pluginsDir, name))
    entries.push({ name, bytes })
  }
  return entries.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name))
}

function resolveDataDir(options: StorageOptions): string {
  if (options.dataDir) return options.dataDir
  if (options.databasePath) return dirname(options.databasePath)
  return getGlobalDataDir(options.mode ?? 'production')
}

/** Recursive byte size of a path; missing or unreadable entries count as 0. */
export async function measurePath(path: string): Promise<number> {
  let info: Awaited<ReturnType<typeof lstat>>
  try {
    info = await lstat(path)
  } catch {
    return 0
  }
  if (info.isSymbolicLink()) return 0
  if (!info.isDirectory()) return info.size

  let entries: string[]
  try {
    entries = await readdir(path)
  } catch {
    return 0
  }

  let total = 0
  for (const entry of entries) {
    total += await measurePath(join(path, entry))
  }
  return total
}

/** Size of a single file directly inside `dir` (0 when absent or not a file). */
async function measureFile(dir: string, name: string): Promise<number> {
  try {
    const info = await lstat(join(dir, name))
    return info.isFile() ? info.size : 0
  } catch {
    return 0
  }
}

export interface StorageOptions {
  mode?: Mode | undefined
  dataDir?: string | undefined
  databasePath?: string | undefined
  /** Live DB connection; opened read-only when absent. */
  db?: Database.Database | null | undefined
}

interface DbStatRow {
  name: string
  bytes: number
}

/**
 * Per-table byte sizes via the `dbstat` virtual table (page ownership,
 * indexes included). Empty map when this SQLite build lacks dbstat.
 */
function readTableSizesOnDisk(db: Database.Database): Map<string, number> {
  const sizes = new Map<string, number>()
  try {
    const rows = db
      .prepare(
        `SELECT m.tbl_name AS name, SUM(d.pgsize) AS bytes
         FROM dbstat d
         JOIN sqlite_master m ON m.name = d.name
         WHERE m.tbl_name IS NOT NULL
         GROUP BY m.tbl_name`,
      )
      .all() as DbStatRow[]
    for (const row of rows) {
      if (typeof row.name === 'string') sizes.set(row.name, row.bytes)
    }
  } catch {
    // dbstat unavailable — caller falls back to payload lengths.
  }
  return sizes
}

/** Fallback when dbstat is unavailable: raw payload lengths per table. */
function readTableSizesFromPayloads(db: Database.Database): Map<string, number> {
  const sizes = new Map<string, number>()
  const queries: [logical: string, table: string, expr: string][] = [
    ['events', 'events', 'LENGTH(CAST(payload AS BLOB))'],
    ['snapshotMessages', 'snapshot_messages', 'LENGTH(CAST(payload AS BLOB))'],
    ['sessionPrompts', 'session_prompts', 'LENGTH(CAST(content AS BLOB))'],
  ]
  for (const [logical, table, expr] of queries) {
    try {
      const row = db.prepare(`SELECT COALESCE(SUM(${expr}), 0) AS bytes FROM ${table}`).get() as
        { bytes: number } | undefined
      sizes.set(logical, row?.bytes ?? 0)
    } catch {
      sizes.set(logical, 0)
    }
  }
  return sizes
}

/**
 * Conversations size: message events, externalised snapshot messages and the
 * prompt index, plus the number of sessions. Uses the live DB connection when
 * given, otherwise opens the database file read-only.
 */
export function measureConversations(
  db: Database.Database | null | undefined,
  databasePath: string | undefined,
  mode: Mode,
): ConversationsStorage {
  const resolvedPath = databasePath ?? join(getGlobalDataDir(mode), 'sessions.db')
  const empty: ConversationsStorage = {
    bytes: 0,
    count: 0,
    tables: { events: 0, snapshotMessages: 0, sessionPrompts: 0 },
  }

  let connection = db ?? null
  let ownsConnection = false
  if (!connection) {
    try {
      connection = new Database(resolvedPath, { readonly: true, fileMustExist: true })
      ownsConnection = true
    } catch {
      return empty
    }
  }

  try {
    const onDisk = readTableSizesOnDisk(connection)
    let tables: ConversationsStorage['tables']
    if (onDisk.size > 0) {
      tables = {
        events: onDisk.get('events') ?? 0,
        snapshotMessages: onDisk.get('snapshot_messages') ?? 0,
        sessionPrompts: onDisk.get('session_prompts') ?? 0,
      }
    } else {
      const payloads = readTableSizesFromPayloads(connection)
      tables = {
        events: payloads.get('events') ?? 0,
        snapshotMessages: payloads.get('snapshotMessages') ?? 0,
        sessionPrompts: payloads.get('sessionPrompts') ?? 0,
      }
    }

    let count = 0
    try {
      const row = connection.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number } | undefined
      count = row?.count ?? 0
    } catch {
      count = 0
    }

    return {
      bytes: tables.events + tables.snapshotMessages + tables.sessionPrompts,
      count,
      tables,
    }
  } finally {
    if (ownsConnection) connection.close()
  }
}

/**
 * Full disk usage breakdown of the OpenFox data directory. Missing or
 * unreadable entries contribute 0 bytes instead of failing the request.
 */
export async function measureStorageUsage(options: StorageOptions = {}): Promise<StorageUsage> {
  const mode = options.mode ?? 'production'
  const rootDir = resolveDataDir(options)
  const databasePath = options.databasePath ?? join(rootDir, 'sessions.db')

  const buckets = new Map<StorageEntryKey, number>()
  const add = (key: StorageEntryKey, bytes: number): void => {
    buckets.set(key, (buckets.get(key) ?? 0) + bytes)
  }

  const conversations = measureConversations(options.db ?? undefined, databasePath, mode)
  add('conversations', conversations.bytes)

  let entries: string[]
  try {
    entries = await readdir(rootDir)
  } catch {
    entries = []
  }

  for (const entry of entries) {
    const dirKey = KNOWN_DIRS[entry]
    if (dirKey) {
      add(dirKey, await measurePath(join(rootDir, entry)))
      continue
    }
    if (CONFIG_FILE_NAMES.includes(entry)) {
      add('config', await measureFile(rootDir, entry))
      continue
    }
    if (entry.startsWith('config.json.')) {
      add('config', await measurePath(join(rootDir, entry)))
      continue
    }
    if (entry === 'sessions.db') {
      // sessions.db itself is represented by the conversations bucket, which
      // measures the conversation tables inside it.
      continue
    }
    if (DB_FILE_NAMES.includes(entry)) {
      add('database', await measureFile(rootDir, entry))
      continue
    }
    add('other', await measurePath(join(rootDir, entry)))
  }

  const breakdown: StorageBreakdownEntry[] = BREAKDOWN_ORDER.map((key) => ({
    key,
    label: BREAKDOWN_LABELS[key],
    bytes: buckets.get(key) ?? 0,
  }))

  const totalBytes = breakdown.reduce((sum, entry) => sum + entry.bytes, 0)
  const plugins = await measurePlugins(rootDir)
  return { totalBytes, rootDir, breakdown, conversations, plugins }
}

async function measureDatabaseFiles(databasePath: string): Promise<number> {
  let total = 0
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      const info = await lstat(`${databasePath}${suffix}`)
      if (info.isFile()) total += info.size
    } catch {
      // Missing companion file — contributes 0.
    }
  }
  return total
}

export interface PruneSessionsTarget {
  id: string
  isRunning: boolean
  updatedAt: string
}

/** Reclaimable bytes still held by freed pages, before any VACUUM runs. */
function measureReclaimableBytes(db: Database.Database): number {
  try {
    const pageSize = db.pragma('page_size', { simple: true }) as number
    const freelist = db.pragma('freelist_count', { simple: true }) as number
    if (!Number.isFinite(pageSize) || !Number.isFinite(freelist)) return 0
    return Math.max(0, pageSize * freelist)
  } catch {
    return 0
  }
}

export interface PruneOptions extends StorageOptions {
  /** Sessions eligible for pruning (all sessions; the predicate is applied here). */
  sessions: PruneSessionsTarget[]
  /** Deletes one session with all its events/snapshots. */
  deleteSession: (sessionId: string) => void
  /** Live DB connection used for the post-delete reclaim; skip when absent. */
  db?: Database.Database | null | undefined
  now?: number | undefined
  /** Sessions that must never be deleted (the caller, live agent turns, ...). */
  protectedSessionIds?: Iterable<string> | undefined
  /**
   * Runs the disk reclaim off the request path. Defaults to a deferred
   * macrotask so the HTTP response is sent before SQLite blocks on VACUUM.
   */
  scheduleReclaim?: ((reclaim: () => void) => void) | undefined
}

function defaultScheduleReclaim(reclaim: () => void): void {
  const timer = setTimeout(reclaim, 0)
  timer.unref?.()
}

/**
 * Deletes sessions whose `updatedAt` is older than `olderThanDays`, that are
 * not running and that are not protected. The VACUUM that actually returns the
 * freed pages to the filesystem is scheduled after the caller responds, so a
 * live database is never locked for the duration of an HTTP request.
 */
export async function pruneOldSessions(olderThanDays: number, options: PruneOptions): Promise<StoragePruneResult> {
  const rootDir = resolveDataDir(options)
  const databasePath = options.databasePath ?? join(rootDir, 'sessions.db')
  const cutoff = (options.now ?? Date.now()) - olderThanDays * DAY_MS
  const protectedIds = new Set(options.protectedSessionIds ?? [])

  const before = await measureDatabaseFiles(databasePath)

  const deletedSessionIds: string[] = []
  const keptSessionIds: string[] = []
  for (const session of options.sessions) {
    if (session.isRunning) continue
    const updatedAt = Date.parse(session.updatedAt)
    if (Number.isNaN(updatedAt) || updatedAt >= cutoff) continue
    if (protectedIds.has(session.id)) {
      keptSessionIds.push(session.id)
      continue
    }
    try {
      options.deleteSession(session.id)
      deletedSessionIds.push(session.id)
    } catch {
      // A single failed delete must not abort the rest of the prune.
    }
  }

  const deleted = deletedSessionIds.length
  const db = options.db ?? null
  let vacuumScheduled = false
  if (db && deleted > 0) {
    const schedule = options.scheduleReclaim ?? defaultScheduleReclaim
    schedule(() => {
      try {
        db.pragma('wal_checkpoint(TRUNCATE)')
        db.exec('VACUUM')
      } catch {
        // Reclaiming space is best-effort; the rows are already gone.
      }
    })
    vacuumScheduled = true
  }

  const after = await measureDatabaseFiles(databasePath)
  const fileDelta = Math.max(0, before - after)
  const reclaimable = db ? measureReclaimableBytes(db) : 0
  const freedBytes = Math.max(fileDelta, reclaimable)

  return {
    deleted,
    freedBytes,
    keptSessionIds,
    deletedSessionIds,
    backupId: null,
    vacuumScheduled,
  }
}
