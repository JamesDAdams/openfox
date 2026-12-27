import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import Database from 'better-sqlite3'
import {
  createBackup,
  listBackups,
  restoreBackup,
  deleteBackup,
  retentionLimit,
  pruneBackupsToRetention,
} from './index.js'
import { SETTINGS_KEYS, setSetting } from '../db/settings.js'
import { closeDatabase, initDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'

describe('backup system', () => {
  let testDir: string
  let configPath: string
  let dbPath: string
  let backupsDir: string

  beforeEach(async () => {
    testDir = await mkdtemp(join(tmpdir(), 'openfox-backup-test-'))
    configPath = join(testDir, 'config.json')
    dbPath = join(testDir, 'sessions.db')
    backupsDir = join(testDir, 'backups')

    await writeFile(configPath, JSON.stringify({ version: '1.0.0', foo: 'bar' }))
    const db = new Database(dbPath)
    db.exec("CREATE TABLE test (id INTEGER PRIMARY KEY, value TEXT); INSERT INTO test (value) VALUES ('original');")
    db.close()
  })

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true })
  })

  it('creates a backup with manifest, config, and database', async () => {
    const manifest = await createBackup({
      backupsDir,
      configPath,
      databasePath: dbPath,
      reason: 'pre-update',
      channel: 'pre-release',
    })

    expect(manifest.id).toBeDefined()
    expect(manifest.reason).toBe('pre-update')
    expect(manifest.channel).toBe('pre-release')
    expect(manifest.files).toContain('config.json')
    expect(manifest.files).toContain('database.db')
    expect(manifest.totalSize).toBeGreaterThan(0)

    const list = await listBackups({ backupsDir })
    expect(list).toHaveLength(1)
    expect(list[0]?.id).toBe(manifest.id)
  })

  it('prunes old backups when maxBackups exceeded', async () => {
    for (let i = 0; i < 4; i++) {
      await createBackup({
        backupsDir,
        configPath,
        databasePath: dbPath,
        reason: `test-${i}`,
        maxBackups: 2,
      })
      await new Promise((r) => setTimeout(r, 10))
    }

    const list = await listBackups({ backupsDir })
    expect(list.length).toBeLessThanOrEqual(2)
  })

  it('keeps only the last 3 backups when the keep-last-three setting is on', async () => {
    closeDatabase()
    const cfg = loadConfig()
    cfg.database.path = ':memory:'
    initDatabase(cfg)
    expect(retentionLimit()).toBe(10)
    setSetting(SETTINGS_KEYS.BACKUPS_KEEP_LAST_THREE, 'true')
    expect(retentionLimit()).toBe(3)

    for (let i = 0; i < 5; i++) {
      await createBackup({ backupsDir, configPath, databasePath: dbPath, reason: `keep3-${i}` })
      await new Promise((r) => setTimeout(r, 10))
    }
    const list = await listBackups({ backupsDir })
    expect(list).toHaveLength(3)
    expect(list[0]?.reason).toBe('keep3-4')
    closeDatabase()
  })

  it('prunes immediately when the keep-last-three setting is turned on', async () => {
    for (let i = 0; i < 5; i++) {
      await createBackup({
        backupsDir,
        configPath,
        databasePath: dbPath,
        reason: `manual-${i}`,
        maxBackups: 10,
      })
      await new Promise((r) => setTimeout(r, 10))
    }
    expect(await listBackups({ backupsDir })).toHaveLength(5)

    closeDatabase()
    const cfg = loadConfig()
    cfg.database.path = ':memory:'
    initDatabase(cfg)
    setSetting(SETTINGS_KEYS.BACKUPS_KEEP_LAST_THREE, 'true')

    // Turning the toggle on must prune right away, not at the next backup.
    await pruneBackupsToRetention({ backupsDir })
    const list = await listBackups({ backupsDir })
    expect(list).toHaveLength(3)
    expect(list[0]?.reason).toBe('manual-4')
    closeDatabase()
  })

  it('reads keep-last-three directly from the database file when no live DB is open (CLI path)', async () => {
    closeDatabase()
    const db = new Database(dbPath)
    db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)')
    db.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
      SETTINGS_KEYS.BACKUPS_KEEP_LAST_THREE,
      'true',
      new Date().toISOString(),
    )
    db.close()

    for (let i = 0; i < 4; i++) {
      await createBackup({ backupsDir, configPath, databasePath: dbPath, reason: `cli-${i}` })
      await new Promise((r) => setTimeout(r, 10))
    }

    const list = await listBackups({ backupsDir })
    expect(list).toHaveLength(3)
    expect(list[0]?.reason).toBe('cli-3')
  })

  it('restores config and database from a backup', async () => {
    const manifest = await createBackup({
      backupsDir,
      configPath,
      databasePath: dbPath,
      reason: 'restore-test',
    })

    await writeFile(configPath, JSON.stringify({ version: '2.0.0', foo: 'corrupted' }))
    const db = new Database(dbPath)
    db.exec("UPDATE test SET value = 'modified'")
    db.close()

    const result = await restoreBackup(manifest.id, {
      backupsDir,
      configPath,
      databasePath: dbPath,
    })

    expect(result.success).toBe(true)
    expect(result.backupId).toBe(manifest.id)

    const restoredConfig = JSON.parse(await readFile(configPath, 'utf-8'))
    expect(restoredConfig.foo).toBe('bar')

    const restoredDb = new Database(dbPath, { readonly: true })
    const row = restoredDb.prepare('SELECT value FROM test WHERE id = 1').get() as { value: string }
    expect(row.value).toBe('original')
    restoredDb.close()
  })

  it('rejects backup ids that escape the backups directory', async () => {
    const victimDir = join(testDir, 'victim')
    await mkdir(victimDir, { recursive: true })

    await expect(deleteBackup('../victim', { backupsDir })).rejects.toThrow(/Invalid backup id/)
    await expect(restoreBackup('../victim', { backupsDir })).rejects.toThrow(/Invalid backup id/)
    expect(existsSync(victimDir)).toBe(true)
  })

  it('defers the database swap and reports a restart when asked to', async () => {
    const manifest = await createBackup({
      backupsDir,
      configPath,
      databasePath: dbPath,
      reason: 'deferred-restore',
    })

    const db = new Database(dbPath)
    db.exec("UPDATE test SET value = 'modified'")
    db.close()

    const pendingRestorePath = join(testDir, 'pending-restore.json')
    const result = await restoreBackup(manifest.id, {
      backupsDir,
      configPath,
      databasePath: dbPath,
      deferDatabase: true,
      pendingRestorePath,
    })

    expect(result.requiresRestart).toBe(true)
    expect(result.restoredFiles).toContain('database.db (pending restart)')

    // Live database untouched: the swap happens at next startup.
    const liveDb = new Database(dbPath, { readonly: true })
    const row = liveDb.prepare('SELECT value FROM test WHERE id = 1').get() as { value: string }
    expect(row.value).toBe('modified')
    liveDb.close()

    // The marker lands where the caller asked, not in the real data directory.
    const marker = JSON.parse(await readFile(pendingRestorePath, 'utf-8')) as { databasePath: string }
    expect(marker.databasePath).toBe(dbPath)
  })

  it('deletes a backup', async () => {
    const manifest = await createBackup({
      backupsDir,
      configPath,
      databasePath: dbPath,
    })

    let list = await listBackups({ backupsDir })
    expect(list).toHaveLength(1)

    const deleted = await deleteBackup(manifest.id, { backupsDir })
    expect(deleted).toBe(true)

    list = await listBackups({ backupsDir })
    expect(list).toHaveLength(0)
  })
})
