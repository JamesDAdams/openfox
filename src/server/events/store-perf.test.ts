import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EventStore, initEventStore } from './store.js'
import type { SessionSnapshot } from './types.js'

function createTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      workdir TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE sessions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      workdir TEXT NOT NULL,
      is_running INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `)
  db.prepare(`INSERT INTO projects VALUES ('p1', 'Proj', '/tmp/p1', '2026-01-01', '2026-01-01')`).run()
  db.prepare(`INSERT INTO sessions VALUES ('s1', 'p1', '/tmp/p1', 0, '2026-01-01', '2026-01-01')`).run()
  db.prepare(`INSERT INTO sessions VALUES ('s2', 'p1', '/tmp/p1', 0, '2026-01-01', '2026-01-01')`).run()
  return db
}

function makeSnapshot(messageCount: number): SessionSnapshot {
  return {
    mode: 'planner',
    phase: 'plan',
    isRunning: false,
    currentContextWindowId: 'win-1',
    criteria: [],
    todos: [],
    metadataEntries: {},
    readFiles: [],
    snapshotSeq: messageCount,
    snapshotAt: Date.now(),
    contextState: {
      currentTokens: 100,
      maxTokens: 100000,
      compactionCount: 0,
      dangerZone: false,
      canCompact: false,
      dynamicContextChanged: false,
    },
    messages: Array.from({ length: messageCount }, (_, idx) => ({
      id: `m-${idx}`,
      role: idx % 2 === 0 ? 'user' : 'assistant',
      content: `message ${idx}`,
      timestamp: 1000 + idx,
    })),
  }
}

describe('EventStore performance optimizations', () => {
  let db: Database.Database
  let store: EventStore

  beforeEach(() => {
    db = createTestDb()
    store = new EventStore(db)
  })

  afterEach(() => {
    store.flushAllPendingDeltas()
    db.close()
  })

  it('buffers message.delta writes while notifying subscribers immediately and flushing before reads', async () => {
    store.append('s1', { type: 'message.start', data: { messageId: 'm1', role: 'assistant' } })

    const received: string[] = []
    const { iterator, unsubscribe } = store.subscribeAll((sid) => sid === 's1')

    store.append('s1', { type: 'message.delta', data: { messageId: 'm1', content: 'Hel' } })
    store.append('s1', { type: 'message.delta', data: { messageId: 'm1', content: 'lo' } })
    store.append('s2', { type: 'message.delta', data: { messageId: 'm2', content: 'ignored' } })

    // Subscribers receive matching deltas immediately, filtered by sessionId.
    received.push(((await iterator.next()).value!.data as { content: string }).content)
    received.push(((await iterator.next()).value!.data as { content: string }).content)
    unsubscribe()
    expect(received).toEqual(['Hel', 'lo'])

    // Before reading/flushing, raw SQL shows only message.start (deltas are buffered).
    const beforeFlush = db.prepare(`SELECT COUNT(*) AS cnt FROM events WHERE session_id = 's1'`).get() as {
      cnt: number
    }
    expect(beforeFlush.cnt).toBe(1)

    // Reading via getEvents flushes all pending deltas atomically in seq order.
    const events = store.getEvents('s1')
    expect(events.map((e) => e.type)).toEqual(['message.start', 'message.delta', 'message.delta'])
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3])
  })

  it('hydrates only the tail of externalized snapshot messages', () => {
    store.append('s1', { type: 'turn.snapshot', data: makeSnapshot(25) })

    const tail = store.getEventsSinceSnapshotTail('s1', 5)
    expect(tail.totalSnapshotMessages).toBe(25)
    expect(tail.snapshot?.messages.map((m) => m.id)).toEqual(['m-20', 'm-21', 'm-22', 'm-23', 'm-24'])

    // Second call returns the cached tail without re-reading snapshot_messages.
    const cachedTail = store.getEventsSinceSnapshotTail('s1', 5)
    expect(cachedTail.snapshot).toBe(tail.snapshot)
    expect(cachedTail.totalSnapshotMessages).toBe(25)

    // Writing a new snapshot invalidates the cached tail.
    store.append('s1', { type: 'turn.snapshot', data: makeSnapshot(30) })
    const refreshedTail = store.getEventsSinceSnapshotTail('s1', 5)
    expect(refreshedTail.totalSnapshotMessages).toBe(30)
    expect(refreshedTail.snapshot?.messages.map((m) => m.id)).toEqual(['m-25', 'm-26', 'm-27', 'm-28', 'm-29'])
  })

  it('cleans up stale running states and unresponded confirmations with single-pass startup SQL', () => {
    store.append('s1', { type: 'running.changed', data: { isRunning: true } })
    store.append('s1', {
      type: 'path.confirmation_pending',
      data: {
        callId: 'c1',
        tool: 'write_file',
        paths: ['/tmp/out'],
        workdir: '/tmp/p1',
        reason: 'outside_workdir',
      },
    })
    store.append('s2', {
      type: 'path.confirmation_pending',
      data: {
        callId: 'c2',
        tool: 'write_file',
        paths: ['/tmp/out2'],
        workdir: '/tmp/p1',
        reason: 'outside_workdir',
      },
    })
    store.append('s2', {
      type: 'path.confirmation_responded',
      data: { callId: 'c2', approved: true, alwaysAllow: false },
    })
    store.flushAllPendingDeltas()

    const freshStore = initEventStore(db)
    const s1Events = freshStore.getEvents('s1')
    expect(s1Events.some((e) => e.type === 'running.changed' && !(e.data as { isRunning: boolean }).isRunning)).toBe(
      true,
    )
    expect(
      s1Events.some((e) => e.type === 'path.confirmation_responded' && (e.data as { callId: string }).callId === 'c1'),
    ).toBe(true)

    // s2 confirmation was already answered — must not emit a duplicate rejection.
    const s2Responded = freshStore.getEvents('s2').filter((e) => e.type === 'path.confirmation_responded')
    expect(s2Responded).toHaveLength(1)
  })
})
