import { readdir, readFile, writeFile, mkdir, copyFile, stat, rm, unlink } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import DatabaseConstructor from 'better-sqlite3'
import type Database from 'better-sqlite3'
import { VERSION } from '../../constants.js'
import { getSetting, SETTINGS_KEYS } from '../db/settings.js'
import {
  getGlobalDataDir,
  getGlobalConfigPath,
  getDatabasePath,
  getAuthConfigPath,
  getAuthKeyPath,
} from '../../cli/paths.js'
import type { Mode } from '../../cli/main.js'

export interface BackupManifest {
  id: string
  timestamp: string
  version: string
  reason: string
  channel?: string
  files: string[]
  totalSize: number
}

export interface BackupOptions {
  mode?: Mode | undefined
  backupsDir?: string | undefined
  databasePath?: string | undefined
  configPath?: string | undefined
  db?: Database.Database | undefined
  reason?: string | undefined
  channel?: string | undefined
  maxBackups?: number | undefined
}

export interface RestoreOptions {
  mode?: Mode | undefined
  backupsDir?: string | undefined
  databasePath?: string | undefined
  configPath?: string | undefined
  /** Defer the database swap to the next startup (used when a live connection is open). */
  deferDatabase?: boolean | undefined
  /** Where the deferred-restore marker is written; defaults to the global data dir. */
  pendingRestorePath?: string | undefined
}

export function getBackupsDir(mode: Mode = 'production'): string {
  return join(getGlobalDataDir(mode), 'backups')
}

export async function createBackup(options: BackupOptions = {}): Promise<BackupManifest> {
  const mode = options.mode ?? 'production'
  const rootDir = options.backupsDir ?? getBackupsDir(mode)
  const id = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}`
  const backupDir = join(rootDir, id)

  await mkdir(backupDir, { recursive: true })

  const files: string[] = []
  let totalSize = 0

  const cfgPath = options.configPath ?? getGlobalConfigPath(mode)
  if (existsSync(cfgPath)) {
    const dest = join(backupDir, 'config.json')
    await copyFile(cfgPath, dest)
    files.push('config.json')
    const s = await stat(dest)
    totalSize += s.size
  }

  const authCfgPath = getAuthConfigPath(mode)
  if (existsSync(authCfgPath)) {
    const dest = join(backupDir, 'auth.json')
    await copyFile(authCfgPath, dest)
    files.push('auth.json')
    const s = await stat(dest)
    totalSize += s.size
  }

  const authKeyPath = getAuthKeyPath(mode)
  if (existsSync(authKeyPath)) {
    const dest = join(backupDir, 'auth.key')
    await copyFile(authKeyPath, dest)
    files.push('auth.key')
    const s = await stat(dest)
    totalSize += s.size
  }

  const dbDest = join(backupDir, 'database.db')
  if (options.db && options.db.name && options.db.name !== ':memory:') {
    await options.db.backup(dbDest)
    files.push('database.db')
    const s = await stat(dbDest)
    totalSize += s.size
  } else {
    const dbPath = options.databasePath ?? getDatabasePath(mode)
    if (existsSync(dbPath)) {
      await copyFile(dbPath, dbDest)
      files.push('database.db')
      const s = await stat(dbDest)
      totalSize += s.size
    }
  }

  const manifest: BackupManifest = {
    id,
    timestamp: new Date().toISOString(),
    version: VERSION,
    reason: options.reason ?? 'manual',
    ...(options.channel ? { channel: options.channel } : {}),
    files,
    totalSize,
  }

  await writeFile(join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8')

  await pruneBackups(rootDir, options.maxBackups ?? retentionLimit(options.databasePath ?? getDatabasePath(mode)))

  return manifest
}

/** Default retention: 10, or 3 when the user opted into "keep only the last 3". */
export const DEFAULT_BACKUP_RETENTION = 10
export const KEEP_LAST_THREE_RETENTION = 3

/**
 * Read the retention setting from the open DB (server) or directly from the
 * SQLite file in read-only mode (CLI `openfox update` / `openfox backup`, which
 * do not call `initDatabase()`).
 */
export function retentionLimit(databasePath?: string): number {
  const inMemory = getSetting(SETTINGS_KEYS.BACKUPS_KEEP_LAST_THREE)
  if (inMemory !== null) {
    return inMemory === 'true' ? KEEP_LAST_THREE_RETENTION : DEFAULT_BACKUP_RETENTION
  }
  if (databasePath && existsSync(databasePath)) {
    let roDb: Database.Database | undefined
    try {
      roDb = new DatabaseConstructor(databasePath, { readonly: true, fileMustExist: true })
      const row = roDb
        .prepare('SELECT value FROM settings WHERE key = ?')
        .get(SETTINGS_KEYS.BACKUPS_KEEP_LAST_THREE) as { value: string } | undefined
      if (row?.value === 'true') return KEEP_LAST_THREE_RETENTION
      return DEFAULT_BACKUP_RETENTION
    } catch {
      return DEFAULT_BACKUP_RETENTION
    } finally {
      roDb?.close()
    }
  }
  return DEFAULT_BACKUP_RETENTION
}

/** Delete the oldest backups beyond the current retention limit, right now. */
export async function pruneBackupsToRetention(
  options: { backupsDir?: string | undefined; databasePath?: string | undefined } = {},
): Promise<void> {
  await pruneBackups(options.backupsDir ?? getBackupsDir('production'), retentionLimit(options.databasePath))
}

async function pruneBackups(backupsDir: string, maxBackups: number): Promise<void> {
  try {
    const all = await listBackups({ backupsDir })
    if (all.length > maxBackups) {
      const toDelete = all.slice(maxBackups)
      for (const item of toDelete) {
        await rm(join(backupsDir, item.id), { recursive: true, force: true })
      }
    }
  } catch (err) {
    console.warn('Failed to prune backups:', err instanceof Error ? err.message : String(err))
  }
}

export async function listBackups(
  options: { mode?: Mode | undefined; backupsDir?: string | undefined } = {},
): Promise<BackupManifest[]> {
  const mode = options.mode ?? 'production'
  const rootDir = options.backupsDir ?? getBackupsDir(mode)

  if (!existsSync(rootDir)) {
    return []
  }

  const entries = await readdir(rootDir, { withFileTypes: true })
  const results: BackupManifest[] = []

  for (const entry of entries) {
    if (entry.isDirectory()) {
      const manifestPath = join(rootDir, entry.name, 'manifest.json')
      if (existsSync(manifestPath)) {
        try {
          const content = await readFile(manifestPath, 'utf-8')
          results.push(JSON.parse(content) as BackupManifest)
        } catch (err) {
          void err
        }
      }
    }
  }

  results.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
  return results
}

const BACKUP_ID_RE = /^backup-[0-9TZ.-]+$/

/**
 * Backup ids come from HTTP route params and are joined into the backups
 * directory, so they must never be able to escape it. Only manifest-generated
 * ids are accepted, and the resolved path is re-checked against the root.
 */
export function resolveBackupDir(rootDir: string, backupId: string): string {
  if (!BACKUP_ID_RE.test(backupId)) {
    throw new Error(`Invalid backup id: ${backupId}`)
  }
  const resolvedRoot = resolve(rootDir)
  const backupDir = resolve(resolvedRoot, backupId)
  if (!backupDir.startsWith(`${resolvedRoot}${sep}`)) {
    throw new Error(`Invalid backup id: ${backupId}`)
  }
  return backupDir
}

export async function restoreBackup(
  backupId: string,
  options: RestoreOptions = {},
): Promise<{ success: boolean; backupId: string; restoredFiles: string[]; requiresRestart: boolean }> {
  const mode = options.mode ?? 'production'
  const rootDir = options.backupsDir ?? getBackupsDir(mode)
  const backupDir = resolveBackupDir(rootDir, backupId)
  const manifestPath = join(backupDir, 'manifest.json')

  if (!existsSync(manifestPath)) {
    throw new Error(`Backup not found: ${backupId}`)
  }

  const manifest = JSON.parse(await readFile(manifestPath, 'utf-8')) as BackupManifest
  const restoredFiles: string[] = []

  const cfgBackup = join(backupDir, 'config.json')
  if (existsSync(cfgBackup)) {
    const cfgPath = options.configPath ?? getGlobalConfigPath(mode)
    await copyFile(cfgBackup, cfgPath)
    restoredFiles.push('config.json')
  }

  const authCfgBackup = join(backupDir, 'auth.json')
  if (existsSync(authCfgBackup)) {
    const authCfgPath = getAuthConfigPath(mode)
    await copyFile(authCfgBackup, authCfgPath)
    restoredFiles.push('auth.json')
  }

  const authKeyBackup = join(backupDir, 'auth.key')
  if (existsSync(authKeyBackup)) {
    const authKeyPath = getAuthKeyPath(mode)
    await copyFile(authKeyBackup, authKeyPath)
    restoredFiles.push('auth.key')
  }

  const dbBackup = join(backupDir, 'database.db')
  if (existsSync(dbBackup)) {
    const dbPath = options.databasePath ?? getDatabasePath(mode)

    // The running server holds database.db open in better-sqlite3. Copying
    // over the same inode would leave SQLite reading a mix of old and new
    // pages, so the database swap is deferred to the next startup via a
    // marker file instead of being applied under a live connection.
    if (options.deferDatabase) {
      const pendingRestorePath = options.pendingRestorePath ?? getPendingRestorePath(mode)
      // An install may not have created its data directory yet (fresh machine,
      // CI runner), and writing the marker must not depend on that.
      await mkdir(dirname(pendingRestorePath), { recursive: true })
      await writeFile(
        pendingRestorePath,
        JSON.stringify({ backupDir, databasePath: dbPath, requestedAt: new Date().toISOString() }, null, 2),
        'utf-8',
      )
      restoredFiles.push('database.db (pending restart)')
      return {
        success: true,
        backupId: manifest.id,
        restoredFiles,
        requiresRestart: true,
      }
    }

    await applyDatabaseRestore(dbBackup, dbPath)
    restoredFiles.push('database.db')
  }

  return {
    success: true,
    backupId: manifest.id,
    restoredFiles,
    requiresRestart: false,
  }
}

async function applyDatabaseRestore(dbBackup: string, dbPath: string): Promise<void> {
  await copyFile(dbBackup, dbPath)
  const walPath = `${dbPath}-wal`
  const shmPath = `${dbPath}-shm`
  if (existsSync(walPath)) await unlink(walPath).catch(() => {})
  if (existsSync(shmPath)) await unlink(shmPath).catch(() => {})
}

export function getPendingRestorePath(mode: Mode = 'production'): string {
  return join(getGlobalDataDir(mode), 'pending-restore.json')
}

/**
 * Apply a deferred database restore written by `restoreBackup`. Called at
 * startup, before the connection is opened, so the swap is safe.
 */
export async function applyPendingRestore(mode: Mode = 'production'): Promise<{ applied: boolean; backupId?: string }> {
  const markerPath = getPendingRestorePath(mode)
  if (!existsSync(markerPath)) return { applied: false }

  const marker = JSON.parse(await readFile(markerPath, 'utf-8')) as {
    backupDir: string
    databasePath: string
  }

  const dbBackup = join(marker.backupDir, 'database.db')
  if (existsSync(dbBackup) && marker.databasePath) {
    await applyDatabaseRestore(dbBackup, marker.databasePath)
  }
  await unlink(markerPath).catch(() => {})

  return { applied: true, backupId: basename(marker.backupDir) }
}

export async function deleteBackup(
  backupId: string,
  options: { mode?: Mode | undefined; backupsDir?: string | undefined } = {},
): Promise<boolean> {
  const mode = options.mode ?? 'production'
  const rootDir = options.backupsDir ?? getBackupsDir(mode)
  const backupDir = resolveBackupDir(rootDir, backupId)

  if (!existsSync(backupDir)) {
    return false
  }

  await rm(backupDir, { recursive: true, force: true })
  return true
}
