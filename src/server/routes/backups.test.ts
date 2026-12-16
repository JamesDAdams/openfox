import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import express from 'express'
import Database from 'better-sqlite3'
import { createBackupRoutes } from './backups.js'

describe('Backup Routes', () => {
  let app: express.Express
  let server: ReturnType<typeof app.listen>
  let baseUrl: string
  let testDir: string
  let configPath: string
  let dbPath: string

  beforeEach(async () => {
    testDir = await mkdtemp(join(tmpdir(), 'openfox-backups-route-test-'))
    configPath = join(testDir, 'config.json')
    dbPath = join(testDir, 'sessions.db')

    await writeFile(configPath, JSON.stringify({ version: '1.0.0', key: 'value' }))
    const db = new Database(dbPath)
    db.exec("CREATE TABLE test (id INTEGER PRIMARY KEY, msg TEXT); INSERT INTO test (msg) VALUES ('init');")
    db.close()

    app = express()
    app.use(express.json())
    app.use(
      '/api/backups',
      createBackupRoutes({
        mode: 'test',
        configPath,
        databasePath: dbPath,
      }),
    )

    return new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://localhost:${(server.address() as any).port}`
        resolve()
      })
    })
  })

  afterEach(async () => {
    server?.close()
    await rm(testDir, { recursive: true, force: true })
  })

  it('lists backups (starts empty)', async () => {
    const res = await fetch(`${baseUrl}/api/backups`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { backups: unknown[] }
    expect(Array.isArray(body.backups)).toBe(true)
  })

  it('creates, restores, and deletes a backup', async () => {
    const createRes = await fetch(`${baseUrl}/api/backups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'route-test', channel: 'pre-release' }),
    })
    expect(createRes.status).toBe(201)
    const createBody = (await createRes.json()) as {
      success: boolean
      backup: { id: string; reason: string; channel: string }
    }
    expect(createBody.success).toBe(true)
    expect(createBody.backup.reason).toBe('route-test')
    expect(createBody.backup.channel).toBe('pre-release')

    const backupId = createBody.backup.id

    const listRes = await fetch(`${baseUrl}/api/backups`)
    const listBody = (await listRes.json()) as { backups: { id: string }[] }
    expect(listBody.backups.some((b) => b.id === backupId)).toBe(true)

    await writeFile(configPath, JSON.stringify({ version: '2.0.0', key: 'tampered' }))

    const restoreRes = await fetch(`${baseUrl}/api/backups/${backupId}/restore`, {
      method: 'POST',
    })
    expect(restoreRes.status).toBe(200)
    const restoreBody = (await restoreRes.json()) as { success: boolean; backupId: string }
    expect(restoreBody.success).toBe(true)
    expect(restoreBody.backupId).toBe(backupId)

    const deleteRes = await fetch(`${baseUrl}/api/backups/${backupId}`, {
      method: 'DELETE',
    })
    expect(deleteRes.status).toBe(200)
  })
})

describe('Backup Routes — storage', () => {
  let app: express.Express
  let server: ReturnType<typeof app.listen>
  let baseUrl: string
  let testDir: string
  let backupsDir: string

  async function startServer(options: Parameters<typeof createBackupRoutes>[0] = {}): Promise<void> {
    app = express()
    app.use(express.json())
    app.use('/api/backups', createBackupRoutes({ mode: 'test', backupsDir, ...options }))
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://localhost:${(server.address() as any).port}`
        resolve()
      })
    })
  }

  async function getConfirmation(): Promise<string> {
    const res = await fetch(`${baseUrl}/api/backups/storage/prune/confirmation`, { method: 'POST' })
    expect(res.status).toBe(200)
    return ((await res.json()) as { token: string }).token
  }

  beforeEach(async () => {
    testDir = await mkdtemp(join(tmpdir(), 'openfox-storage-route-test-'))
    backupsDir = join(testDir, 'backups')
  })

  afterEach(async () => {
    server?.close()
    await rm(testDir, { recursive: true, force: true })
  })

  it('GET /storage returns 401 when auth rejects', async () => {
    await startServer({ requireAuth: async () => false })
    const res = await fetch(`${baseUrl}/api/backups/storage`)
    expect(res.status).toBe(401)
  })

  it('GET /storage returns the usage shape', async () => {
    const dbPath = join(testDir, 'sessions.db')
    const db = new Database(dbPath)
    db.exec(
      'CREATE TABLE sessions (id TEXT PRIMARY KEY); CREATE TABLE events (id INTEGER PRIMARY KEY, session_id TEXT, payload TEXT);',
    )
    db.prepare('INSERT INTO sessions (id) VALUES (?)').run('s1')
    db.prepare('INSERT INTO events (session_id, payload) VALUES (?, ?)').run('s1', 'x'.repeat(1024))
    db.close()
    await writeFile(join(testDir, 'config.json'), JSON.stringify({ a: 1 }))

    await startServer({ databasePath: dbPath, configPath: join(testDir, 'config.json') })
    const res = await fetch(`${baseUrl}/api/backups/storage`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      totalBytes: number
      rootDir: string
      breakdown: { key: string; label: string; bytes: number }[]
      conversations: { bytes: number; count: number; tables: Record<string, number> }
    }
    expect(body.rootDir).toBe(testDir)
    expect(body.conversations.count).toBe(1)
    expect(body.conversations.tables).toHaveProperty('events')
    expect(body.conversations.tables).toHaveProperty('snapshotMessages')
    expect(body.conversations.tables).toHaveProperty('sessionPrompts')
    expect(body.breakdown.some((entry) => entry.key === 'conversations')).toBe(true)
    expect(body.totalBytes).toBeGreaterThan(0)
  })

  it('POST /storage/prune refuses requests without a confirmation token', async () => {
    const dbPath = join(testDir, 'sessions.db')
    await startServer({ databasePath: dbPath, deleteSession: () => {} })

    const res = await fetch(`${baseUrl}/api/backups/storage/prune`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ olderThanDays: 90 }),
    })
    expect(res.status).toBe(403)
  })

  it('refuses agent-originated prune and confirmation requests', async () => {
    const dbPath = join(testDir, 'sessions.db')
    const deleted: string[] = []
    await startServer({ databasePath: dbPath, deleteSession: (id) => deleted.push(id) })

    const confirmRes = await fetch(`${baseUrl}/api/backups/storage/prune/confirmation`, {
      method: 'POST',
      headers: { 'x-openfox-agent-origin': '1' },
    })
    expect(confirmRes.status).toBe(403)

    const pruneRes = await fetch(`${baseUrl}/api/backups/storage/prune`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-openfox-agent-origin': '1' },
      body: JSON.stringify({ olderThanDays: 90 }),
    })
    expect(pruneRes.status).toBe(403)
    expect(deleted).toEqual([])
  })

  it('rejects a confirmation token reused twice', async () => {
    const dbPath = join(testDir, 'sessions.db')
    await startServer({ databasePath: dbPath, listSessions: () => [], deleteSession: () => {} })
    const token = await getConfirmation()

    const first = await fetch(`${baseUrl}/api/backups/storage/prune`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-openfox-prune-confirmation': token },
      body: JSON.stringify({ olderThanDays: 90 }),
    })
    expect(first.status).toBe(200)

    const second = await fetch(`${baseUrl}/api/backups/storage/prune`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-openfox-prune-confirmation': token },
      body: JSON.stringify({ olderThanDays: 90 }),
    })
    expect(second.status).toBe(403)
  })

  it('POST /storage/prune rejects invalid olderThanDays, including values under the retention floor', async () => {
    const dbPath = join(testDir, 'sessions.db')
    await startServer({ databasePath: dbPath, deleteSession: () => {} })

    for (const olderThanDays of [0, -5, 1.5, 'abc', null, 1, 6]) {
      const token = await getConfirmation()
      const res = await fetch(`${baseUrl}/api/backups/storage/prune`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-openfox-prune-confirmation': token },
        body: JSON.stringify({ olderThanDays }),
      })
      expect(res.status).toBe(400)
    }
  })

  it('POST /storage/prune takes a backup before deleting anything', async () => {
    const dbPath = join(testDir, 'sessions.db')
    const deleted: string[] = []
    const oldDate = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString()
    await startServer({
      databasePath: dbPath,
      configPath: join(testDir, 'config.json'),
      listSessions: () => [{ id: 'old', isRunning: false, updatedAt: oldDate }],
      deleteSession: (id) => deleted.push(id),
    })

    const token = await getConfirmation()
    const res = await fetch(`${baseUrl}/api/backups/storage/prune`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-openfox-prune-confirmation': token },
      body: JSON.stringify({ olderThanDays: 90 }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { backupId: string | null; deleted: number }
    expect(body.backupId).toBeTruthy()
    expect(body.deleted).toBe(1)

    const listRes = await fetch(`${baseUrl}/api/backups`)
    const listBody = (await listRes.json()) as { backups: { id: string; reason: string }[] }
    expect(listBody.backups.some((b) => b.id === body.backupId && b.reason === 'pre-prune')).toBe(true)
  })

  it('POST /storage/prune aborts when the backup cannot be created', async () => {
    const dbPath = join(testDir, 'sessions.db')
    const oldDate = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString()
    const deleted: string[] = []
    await startServer({
      databasePath: dbPath,
      backup: async () => {
        throw new Error('disk full')
      },
      listSessions: () => [{ id: 'old', isRunning: false, updatedAt: oldDate }],
      deleteSession: (id) => deleted.push(id),
    })

    const token = await getConfirmation()
    const res = await fetch(`${baseUrl}/api/backups/storage/prune`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-openfox-prune-confirmation': token },
      body: JSON.stringify({ olderThanDays: 90 }),
    })
    expect(res.status).toBe(500)
    expect(deleted).toEqual([])
  })

  it('POST /storage/prune never deletes the caller session nor a running turn session', async () => {
    const dbPath = join(testDir, 'sessions.db')
    const oldDate = new Date(Date.now() - 400 * 30 * 24 * 60 * 60 * 1000).toISOString()
    const recentDate = new Date().toISOString()
    const deleted: string[] = []
    let notified: string[] = []

    await startServer({
      databasePath: dbPath,
      listSessions: () => [
        { id: 'old', isRunning: false, updatedAt: oldDate },
        { id: 'caller', isRunning: false, updatedAt: oldDate },
        { id: 'live-turn', isRunning: false, updatedAt: oldDate },
        { id: 'running', isRunning: true, updatedAt: oldDate },
        { id: 'recent', isRunning: false, updatedAt: recentDate },
      ],
      getActiveTurnSessionIds: () => ['live-turn'],
      deleteSession: (id) => deleted.push(id),
      onSessionsDeleted: (ids) => {
        notified = ids
      },
    })

    const token = await getConfirmation()
    const res = await fetch(`${baseUrl}/api/backups/storage/prune`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-openfox-prune-confirmation': token,
        'x-openfox-session-id': 'caller',
      },
      body: JSON.stringify({ olderThanDays: 90 }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      deleted: number
      freedBytes: number
      keptSessionIds: string[]
      deletedSessionIds: string[]
    }
    expect(deleted).toEqual(['old'])
    expect(notified).toEqual(['old'])
    expect(body.deleted).toBe(1)
    expect(body.deletedSessionIds).toEqual(['old'])
    expect(body.keptSessionIds.sort()).toEqual(['caller', 'live-turn'])
    expect(body.freedBytes).toBeGreaterThanOrEqual(0)
  })
})
