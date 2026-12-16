import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import Database from 'better-sqlite3'
import { measurePath, measureStorageUsage, pruneOldSessions } from './storage.js'

/** Builds a minimal sessions.db with the conversation tables the app uses. */
function seedDatabase(path: string): void {
  const db = new Database(path)
  db.exec(`
    CREATE TABLE sessions (id TEXT PRIMARY KEY, is_running INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
    CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE snapshot_messages (session_id TEXT NOT NULL, snapshot_seq INTEGER NOT NULL, position INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE session_prompts (session_id TEXT NOT NULL, message_id TEXT NOT NULL, content TEXT NOT NULL);
  `)
  const insertSession = db.prepare('INSERT INTO sessions (id, is_running, updated_at) VALUES (?, ?, ?)')
  const insertEvent = db.prepare('INSERT INTO events (session_id, payload) VALUES (?, ?)')
  for (let i = 0; i < 5; i++) {
    insertSession.run(`s${i}`, 0, new Date().toISOString())
    insertEvent.run(`s${i}`, 'x'.repeat(2048))
  }
  db.close()
}

describe('storage measurement', () => {
  let testDir: string

  beforeEach(async () => {
    testDir = await mkdtemp(join(tmpdir(), 'openfox-storage-test-'))
  })

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true })
  })

  it('measurePath returns 0 for a missing path and the byte size for a file', async () => {
    expect(await measurePath(join(testDir, 'nope'))).toBe(0)
    const file = join(testDir, 'file.txt')
    await writeFile(file, 'hello')
    expect(await measurePath(file)).toBe(5)
  })

  it('breaks usage down by category and reports conversations', async () => {
    const dbPath = join(testDir, 'sessions.db')
    seedDatabase(dbPath)
    await writeFile(join(testDir, 'config.json'), JSON.stringify({ a: 1 }))
    await mkdir(join(testDir, 'backups', 'b1'), { recursive: true })
    await writeFile(join(testDir, 'backups', 'b1', 'manifest.json'), '{}'.repeat(100))
    await mkdir(join(testDir, 'plugins', 'p'), { recursive: true })
    await writeFile(join(testDir, 'plugins', 'p', 'index.js'), 'x'.repeat(500))

    const usage = await measureStorageUsage({ dataDir: testDir, databasePath: dbPath })

    const byKey = new Map(usage.breakdown.map((entry) => [entry.key, entry.bytes]))
    expect(byKey.get('plugins')).toBe(500)
    expect(byKey.get('backups')).toBeGreaterThan(0)
    expect(byKey.get('config')).toBeGreaterThan(0)
    expect(usage.conversations.count).toBe(5)
    expect(usage.conversations.bytes).toBeGreaterThan(0)
    expect(usage.totalBytes).toBe(usage.breakdown.reduce((sum, e) => sum + e.bytes, 0))
    expect(usage.rootDir).toBe(testDir)
  })

  it('reports each installed plugin with its own byte size, largest first', async () => {
    const dbPath = join(testDir, 'sessions.db')
    seedDatabase(dbPath)
    await mkdir(join(testDir, 'plugins', 'small-plugin', 'dist'), { recursive: true })
    await writeFile(join(testDir, 'plugins', 'small-plugin', 'dist', 'index.js'), 'x'.repeat(100))
    await mkdir(join(testDir, 'plugins', 'big-plugin', 'node_modules', 'dep'), { recursive: true })
    await writeFile(join(testDir, 'plugins', 'big-plugin', 'node_modules', 'dep', 'index.js'), 'x'.repeat(4000))

    const usage = await measureStorageUsage({ dataDir: testDir, databasePath: dbPath })

    expect(usage.plugins.map((plugin) => plugin.name)).toEqual(['big-plugin', 'small-plugin'])
    expect(usage.plugins.find((plugin) => plugin.name === 'big-plugin')!.bytes).toBe(4000)
    expect(usage.plugins.find((plugin) => plugin.name === 'small-plugin')!.bytes).toBe(100)
    const pluginBucket = usage.breakdown.find((entry) => entry.key === 'plugins')!.bytes
    expect(pluginBucket).toBe(usage.plugins.reduce((sum, plugin) => sum + plugin.bytes, 0))
  })

  it('reports an empty plugin list when no plugins directory exists', async () => {
    const usage = await measureStorageUsage({
      dataDir: testDir,
      databasePath: join(testDir, 'sessions.db'),
    })
    expect(usage.plugins).toEqual([])
  })

  it('tolerates an entirely missing data directory', async () => {
    const usage = await measureStorageUsage({
      dataDir: join(testDir, 'missing'),
      databasePath: join(testDir, 'missing', 'sessions.db'),
    })
    expect(usage.totalBytes).toBe(0)
    expect(usage.conversations.bytes).toBe(0)
    expect(usage.conversations.count).toBe(0)
    expect(usage.breakdown.every((entry) => entry.bytes === 0)).toBe(true)
  })
})

describe('pruneOldSessions', () => {
  let testDir: string
  let dbPath: string

  beforeEach(async () => {
    testDir = await mkdtemp(join(tmpdir(), 'openfox-prune-test-'))
    dbPath = join(testDir, 'sessions.db')
    seedDatabase(dbPath)
  })

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true })
  })

  it('deletes only old non-running sessions and reports freed bytes', async () => {
    const db = new Database(dbPath)
    const oldDate = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000).toISOString()
    const recentDate = new Date().toISOString()
    const deleted: string[] = []

    const result = await pruneOldSessions(90, {
      dataDir: testDir,
      databasePath: dbPath,
      db,
      sessions: [
        { id: 'old', isRunning: false, updatedAt: oldDate },
        { id: 'running', isRunning: true, updatedAt: oldDate },
        { id: 'recent', isRunning: false, updatedAt: recentDate },
      ],
      deleteSession: (id) => {
        deleted.push(id)
        db.prepare('DELETE FROM sessions WHERE id = ?').run(id)
      },
    })

    expect(deleted).toEqual(['old'])
    expect(result.deleted).toBe(1)
    expect(result.freedBytes).toBeGreaterThanOrEqual(0)
    db.close()
  })

  it('deletes nothing when no session is old enough', async () => {
    const db = new Database(dbPath)
    const deleted: string[] = []
    const result = await pruneOldSessions(365, {
      dataDir: testDir,
      databasePath: dbPath,
      db,
      sessions: [{ id: 'recent', isRunning: false, updatedAt: new Date().toISOString() }],
      deleteSession: (id) => deleted.push(id),
    })
    expect(deleted).toEqual([])
    expect(result.deleted).toBe(0)
    db.close()
  })

  it('never deletes protected sessions and reports them as kept', async () => {
    const db = new Database(dbPath)
    const oldDate = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000).toISOString()
    const deleted: string[] = []

    const result = await pruneOldSessions(90, {
      dataDir: testDir,
      databasePath: dbPath,
      db,
      sessions: [
        { id: 'caller', isRunning: false, updatedAt: oldDate },
        { id: 'old', isRunning: false, updatedAt: oldDate },
      ],
      protectedSessionIds: ['caller'],
      scheduleReclaim: () => {},
      deleteSession: (id) => deleted.push(id),
    })

    expect(deleted).toEqual(['old'])
    expect(result.deleted).toBe(1)
    expect(result.deletedSessionIds).toEqual(['old'])
    expect(result.keptSessionIds).toEqual(['caller'])
    db.close()
  })

  it('schedules the VACUUM after returning instead of running it inline', async () => {
    const db = new Database(dbPath)
    const oldDate = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000).toISOString()
    const scheduled: (() => void)[] = []

    const result = await pruneOldSessions(90, {
      dataDir: testDir,
      databasePath: dbPath,
      db,
      sessions: [{ id: 'old', isRunning: false, updatedAt: oldDate }],
      scheduleReclaim: (reclaim) => scheduled.push(reclaim),
      deleteSession: (id) => {
        db.prepare('DELETE FROM sessions WHERE id = ?').run(id)
      },
    })

    expect(result.vacuumScheduled).toBe(true)
    expect(scheduled).toHaveLength(1)
    expect(result.deleted).toBe(1)
    scheduled[0]!()
    expect(db.pragma('freelist_count', { simple: true })).toBe(0)
    db.close()
  })

  it('does not schedule a reclaim when nothing was deleted', async () => {
    const db = new Database(dbPath)
    let scheduledCount = 0
    const result = await pruneOldSessions(90, {
      dataDir: testDir,
      databasePath: dbPath,
      db,
      sessions: [{ id: 'recent', isRunning: false, updatedAt: new Date().toISOString() }],
      scheduleReclaim: () => {
        scheduledCount++
      },
      deleteSession: () => {},
    })
    expect(result.vacuumScheduled).toBe(false)
    expect(scheduledCount).toBe(0)
    db.close()
  })
})
