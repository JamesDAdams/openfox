/**
 * EventStore - Single source of truth for session events
 *
 * Responsibilities:
 * - Persist events to SQLite with per-session sequence numbers
 * - Provide event retrieval and replay
 * - Manage live subscriptions with async iterators
 * - Handle snapshots for efficient session loading
 *
 * Design:
 * - All events are append-only and immutable
 * - Sequence numbers are per-session (1, 2, 3...)
 * - Subscribers receive events in real-time via async iterators
 * - Snapshots enable efficient replay (skip to snapshot, replay from there)
 */

import type Database from 'better-sqlite3'
import { existsSync, statSync, unlinkSync } from 'node:fs'
import type { TurnEvent, StoredEvent, SessionSnapshot, SnapshotMessage } from './types.js'
import { logger } from '../utils/logger.js'
import { foldSessionState, buildSnapshot, trimSnapshotStreamingOutput } from './folding.js'
import { SETTINGS_KEYS } from '../db/settings.js'
import { touchActiveTurn } from '../session/active-turns.js'

// Rollback backups (.pre-de-dup.bak) are held for 10 days after creation, then
// auto-pruned on the next migration invocation (startup auto-run or manual
// script). Long enough to recover from a bad migration, short enough that a
// 1GB+ copy is not left on disk forever.
const SNAPSHOT_BACKUP_RETENTION_MS = 10 * 24 * 60 * 60 * 1000

/**
 * Detect a UNIQUE constraint violation (e.g. another openfox instance writing
 * to the same database concurrently). Used to retry appends with the next seq.
 */
function isUniqueConstraintError(error: unknown): boolean {
  const err = error as NodeJS.ErrnoException
  return err?.code === 'SQLITE_CONSTRAINT_UNIQUE' || (err?.message ?? '').includes('UNIQUE constraint failed')
}

// ============================================================================
// Types
// ============================================================================

interface Subscriber {
  sessionId: string
  callback: (event: StoredEvent) => void
  close: () => void // Function to close the iterator
  closed: boolean
}

interface GlobalSubscriber {
  wsId: number // Unique ID for this subscription
  callback: (event: StoredEvent) => void
  close: () => void
  closed: boolean
  filter?: (sessionId: string) => boolean
}

interface PendingEventRow {
  seq: number
  timestamp: number
  eventType: TurnEvent['type']
  payload: string
}

const STREAM_DELTA_FLUSH_MS = 150
const BUFFERED_EVENT_TYPES = new Set<TurnEvent['type']>(['message.delta', 'message.thinking'])

interface EventRow {
  id: number
  session_id: string
  seq: number
  timestamp: number
  event_type: string
  payload: string
}

// ============================================================================
// Async Iterator Helpers
// ============================================================================

function createEventIterator(
  state: SubscriberState,
  subscriber: Subscriber | GlobalSubscriber,
): AsyncIterableIterator<StoredEvent> {
  return {
    [Symbol.asyncIterator]() {
      return this
    },
    async next(): Promise<IteratorResult<StoredEvent>> {
      if (state.closed) {
        return { value: undefined, done: true }
      }

      const queued = state.queue.shift()
      if (queued) {
        return { value: queued, done: false }
      }

      return new Promise((resolve) => {
        state.resolveNext = resolve as (value: IteratorResult<StoredEvent>) => void
      })
    },
    async return(): Promise<IteratorResult<StoredEvent>> {
      state.closed = true
      subscriber.closed = true
      return { value: undefined, done: true }
    },
  }
}

function createIteratorState(): {
  closed: boolean
  queue: StoredEvent[]
  resolveNext: ((value: IteratorResult<StoredEvent>) => void) | null
  closeIterator: () => void
} {
  const state = {
    closed: false as boolean,
    queue: [] as StoredEvent[],
    resolveNext: null as ((value: IteratorResult<StoredEvent>) => void) | null,
    closeIterator: () => {
      state.closed = true
      if (state.resolveNext) {
        state.resolveNext({ value: undefined, done: true })
        state.resolveNext = null
      }
    },
  }

  return state
}

type SubscriberState = ReturnType<typeof createIteratorState>

function createSubscriber(
  state: SubscriberState,
  id: { sessionId: string } | { wsId: number },
): Subscriber | GlobalSubscriber {
  return {
    ...id,
    callback: (event: StoredEvent) => {
      if (state.closed) return

      if (state.resolveNext) {
        state.resolveNext({ value: event, done: false })
        state.resolveNext = null
      } else {
        state.queue.push(event)
      }
    },
    close: state.closeIterator,
    closed: false,
  }
}

// ============================================================================
// EventStore Implementation
// ============================================================================

export class EventStore {
  private db: Database.Database
  private statements: Map<string, Database.Statement> = new Map()
  private nextSeqCache: Map<string, number> = new Map()
  private pendingDeltas: Map<string, PendingEventRow[]> = new Map()
  private deltaFlushTimer: ReturnType<typeof setTimeout> | null = null
  private subscribers: Map<string, Set<Subscriber>> = new Map()
  private globalSubscribers: Map<number, GlobalSubscriber> = new Map()
  private globalSubscriberIdCounter = 0
  // Parsed latest-snapshot cache per session. Snapshots can be tens of MB of
  // JSON; re-parsing them on every session load (REST, WS, sidebar list) costs
  // hundreds of ms. Invalidated on every write path (append, delete, cleanup).
  // This is a pragmatic stopgap: the real fix is shrinking the 47MB snapshots
  // themselves (compaction refactor, out of scope) — the cache hides the cost
  // without removing it.
  private snapshotCache: Map<string, { stored: StoredEvent; bytes: number }> = new Map()
  private snapshotCacheBytes = 0
  private static readonly SNAPSHOT_CACHE_MAX_ENTRIES = 16
  private static readonly SNAPSHOT_CACHE_MAX_BYTES = 128 * 1024 * 1024
  private tailSnapshotCache: Map<
    string,
    { snapshot: SessionSnapshot; totalSnapshotMessages: number; seq: number; bytes: number }
  > = new Map()
  private tailSnapshotCacheBytes = 0
  private static readonly TAIL_CACHE_MAX_ENTRIES = 16
  private static readonly TAIL_CACHE_MAX_BYTES = 96 * 1024 * 1024
  // Recent user prompts per session (sidebar list). Computed once from the
  // snapshot + message.start events, then served from memory. Bounded — small
  // arrays, but a long-lived server must not accumulate one per listed
  // session; entries are also dropped when their session is written to.
  private promptsCache: Map<string, Array<{ id: string; content: string; timestamp: string }>> = new Map()
  private static readonly PROMPTS_CACHE_MAX_ENTRIES = 64
  // Row cap for the message.start query feeding the prompts cache. Kept above
  // any realistic caller limit so the cached result is not clipped to whatever
  // limit the first caller happened to request.
  private static readonly PROMPTS_QUERY_LIMIT = 100

  constructor(db: Database.Database) {
    this.db = db
    this.initSchema()
  }

  private stmt(sql: string): Database.Statement {
    let prepared = this.statements.get(sql)
    if (!prepared) {
      prepared = this.db.prepare(sql)
      this.statements.set(sql, prepared)
    }
    return prepared
  }

  private scheduleDeltaFlush(): void {
    if (this.deltaFlushTimer !== null) return
    this.deltaFlushTimer = setTimeout(() => {
      this.deltaFlushTimer = null
      this.flushAllPendingDeltas()
    }, STREAM_DELTA_FLUSH_MS)
    this.deltaFlushTimer.unref?.()
  }

  /**
   * Persist buffered high-frequency streaming events (`message.delta` /
   * `message.thinking`) for one session in a single SQLite transaction.
   *
   * Called automatically before any read, non-delta write, deletion, or
   * consolidation so readers always observe the exact ordered event log.
   */
  flushPendingDeltas(sessionId: string): void {
    const batch = this.pendingDeltas.get(sessionId)
    if (!batch || batch.length === 0) return
    this.pendingDeltas.delete(sessionId)
    if (this.db.open === false) return

    const insert = this.stmt(
      `INSERT INTO events (session_id, seq, timestamp, event_type, payload)
       VALUES (?, ?, ?, ?, ?)`,
    )

    let offset = 0
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const transaction = this.db.transaction(() => {
          for (const row of batch) {
            insert.run(sessionId, row.seq + offset, row.timestamp, row.eventType, row.payload)
          }
        })
        transaction()
        if (offset > 0) {
          this.nextSeqCache.delete(sessionId)
        }
        return
      } catch (error) {
        if (!isUniqueConstraintError(error) || attempt === 99) throw error
        offset++
      }
    }
  }

  /** Persist buffered streaming events for all sessions. */
  flushAllPendingDeltas(): void {
    if (this.deltaFlushTimer !== null) {
      clearTimeout(this.deltaFlushTimer)
      this.deltaFlushTimer = null
    }
    if (this.pendingDeltas.size === 0) return
    for (const sessionId of Array.from(this.pendingDeltas.keys())) {
      this.flushPendingDeltas(sessionId)
    }
  }

  // --------------------------------------------------------------------------
  // Schema
  // --------------------------------------------------------------------------

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        UNIQUE(session_id, seq)
      )
    `)

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_events_session_seq 
      ON events(session_id, seq)
    `)

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_events_session_type 
      ON events(session_id, event_type)
    `)

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tombstones (
        session_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        UNIQUE(session_id, seq)
      )
    `)

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_tombstones_session_seq 
      ON tombstones(session_id, seq)
    `)

    // Denormalised real-user-prompt index. Reconstructing a session's recent
    // prompts used to require reading and JSON-parsing its latest snapshot
    // (59MB for our largest session), which made the /api/sessions full-corpus
    // scan take ~5s. This table is append-only, tiny, and answered by a single
    // indexed query. Backfilled from the existing event log on creation.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS session_prompts (
        session_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        content TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        PRIMARY KEY (session_id, message_id)
      )
    `)
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_session_prompts_recent
      ON session_prompts(session_id, timestamp DESC)
    `)

    // Snapshot messages live outside the snapshot payload.
    //
    // A snapshot embeds the whole conversation, so its JSON reached 59MB for a
    // long session and every read paid a full JSON.parse — the dominant cost of
    // streaming (a fold per broadcast) and of opening a session. Splitting the
    // messages into their own rows keeps the snapshot row small and lets a
    // reader load them incrementally. Fully backward compatible: a snapshot
    // WITHOUT the `messagesExternalized` marker keeps its inline messages, and
    // `getLatestSnapshot` hydrates either shape into the same object.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS snapshot_messages (
        session_id TEXT NOT NULL,
        snapshot_seq INTEGER NOT NULL,
        position INTEGER NOT NULL,
        payload TEXT NOT NULL,
        PRIMARY KEY (session_id, snapshot_seq, position)
      )
    `)
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_snapshot_messages_seq
      ON snapshot_messages(session_id, snapshot_seq)
    `)
  }

  /**
   * One-time population of `session_prompts` from the existing event log.
   *
   * Deliberately NOT called from the constructor: on a 2GB database it costs
   * ~16s (it must JSON.parse every latest snapshot once). It runs from the
   * same `setImmediate` startup block as the other maintenance work, so boot is
   * never blocked, and it is flag-guarded so it happens once per database.
   *
   * The work is chunked one session per macrotask: a monolithic 16s
   * transaction would hold the single JS thread and make every other session's
   * streaming stall. `onDone` fires when the whole backfill has completed (or
   * was already done).
   */
  backfillSessionPrompts(onDone?: () => void): void {
    try {
      const marker = this.db
        .prepare(`SELECT value FROM settings WHERE key = ?`)
        .get('maintenance.sessionPromptsBackfilled') as { value: string } | undefined
      if (marker?.value === 'true') {
        onDone?.()
        return
      }
    } catch {
      // No settings table (tests / partial schema): backfill is best-effort.
    }

    // Sessions that still need indexing: anything with a snapshot or a
    // message.start that is not represented yet.
    let pending: string[]
    try {
      pending = (
        this.db
          .prepare(
            `SELECT DISTINCT session_id AS id FROM events
             WHERE event_type IN ('turn.snapshot', 'message.start')`,
          )
          .all() as Array<{ id: string }>
      ).map((row) => row.id)
    } catch {
      onDone?.()
      return
    }

    const insert = this.db.prepare(
      `INSERT OR IGNORE INTO session_prompts (session_id, message_id, content, timestamp) VALUES (?, ?, ?, ?)`,
    )
    const insertSnapshot = this.db.prepare(
      `SELECT payload FROM events WHERE session_id = ? AND event_type = 'turn.snapshot'
       ORDER BY seq DESC LIMIT 1`,
    )
    const insertStarts = this.db.prepare(
      `SELECT timestamp AS ts, payload AS payload FROM events
       WHERE session_id = ? AND event_type = 'message.start'
         AND json_extract(payload, '$.role') = 'user'
         AND json_extract(payload, '$.isSystemGenerated') IS NULL
         AND json_extract(payload, '$.messageKind') IS NULL
         AND json_extract(payload, '$.subAgentType') IS NULL`,
    )

    const indexOne = this.db.transaction((sessionId: string) => {
      const snapshotRow = insertSnapshot.get(sessionId) as { payload: string } | undefined
      if (snapshotRow) {
        try {
          const parsed = JSON.parse(snapshotRow.payload) as { messages?: Array<Record<string, unknown>> }
          for (const msg of parsed.messages ?? []) {
            const ok =
              msg['role'] === 'user' && !msg['isSystemGenerated'] && !msg['messageKind'] && !msg['subAgentType']
            if (!ok) continue
            insert.run(sessionId, String(msg['id']), String(msg['content'] ?? ''), Number(msg['timestamp'] ?? 0))
          }
        } catch {
          // Corrupt snapshot: skip this session's snapshot source.
        }
      }

      const starts = insertStarts.all(sessionId) as Array<{ ts: number; payload: string }>
      for (const row of starts) {
        try {
          const parsed = JSON.parse(row.payload) as { messageId?: string; content?: string }
          if (!parsed.messageId) continue
          insert.run(sessionId, parsed.messageId, parsed.content ?? '', row.ts)
        } catch {
          // Corrupt event: skip.
        }
      }
    })

    let index = 0
    const step = (): void => {
      // Yield between sessions so streaming turns keep the thread responsive.
      if (index >= pending.length) {
        try {
          this.db
            .prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`)
            .run('maintenance.sessionPromptsBackfilled', 'true')
        } catch {
          // Settings table absent — idempotent on next boot.
        }
        onDone?.()
        return
      }
      const sessionId = pending[index++]!
      try {
        indexOne(sessionId)
        // Seed the read cache with what we just indexed so the sidebar does not
        // re-query (or hit the lazy fallback) for a session we just swept.
        const cached = this.promptsCache.get(sessionId)
        if (!cached) {
          const rows = this.db
            .prepare(
              `SELECT message_id AS id, content, timestamp FROM session_prompts
               WHERE session_id = ? ORDER BY timestamp DESC LIMIT ?`,
            )
            .all(sessionId, EventStore.PROMPTS_QUERY_LIMIT) as Array<{
            id: string
            content: string
            timestamp: number
          }>
          this.setRecentUserPrompts(
            sessionId,
            rows.map((row) => ({
              id: row.id,
              content: row.content,
              timestamp: new Date(row.timestamp).toISOString(),
            })),
          )
        }
      } catch {
        // Best-effort: a single bad session must not stop the sweep.
      }
      setImmediate(step)
    }
    setImmediate(step)
  }

  // --------------------------------------------------------------------------
  // Append
  // --------------------------------------------------------------------------

  /**
   * Append a single event to a session
   */
  append(sessionId: string, event: TurnEvent): StoredEvent {
    if (!sessionId || typeof sessionId !== 'string') {
      throw new Error('Invalid sessionId: must be a non-empty string')
    }
    if (!event || typeof event.type !== 'string' || !event.type) {
      throw new Error('Invalid event: must have a type property')
    }
    if (!event.data || typeof event.data !== 'object') {
      throw new Error('Invalid event: must have data object')
    }

    const timestamp = Date.now()
    const isBuffered = BUFFERED_EVENT_TYPES.has(event.type)

    if (isBuffered) {
      // Preserve FK safety when a session is deleted mid-stream: only skip the
      // existence check when `nextSeqCache` proves the session is live.
      if (!this.nextSeqCache.has(sessionId)) {
        const exists = this.stmt(`SELECT 1 FROM sessions WHERE id = ?`).get(sessionId)
        if (!exists) {
          throw new Error('FOREIGN KEY constraint failed')
        }
      }
      const seq = this.allocateNextSeq(sessionId)
      const payload = JSON.stringify(event.data)
      let queue = this.pendingDeltas.get(sessionId)
      if (!queue) {
        queue = []
        this.pendingDeltas.set(sessionId, queue)
      }
      queue.push({ seq, timestamp, eventType: event.type, payload })
      this.scheduleDeltaFlush()

      const stored: StoredEvent = {
        seq,
        timestamp,
        sessionId,
        type: event.type,
        data: event.data,
      }
      this.notifySubscribers(sessionId, stored)
      touchActiveTurn(sessionId, timestamp)
      return stored
    }

    // Preserve strict causal ordering: flush any buffered deltas before a
    // non-delta event is persisted.
    this.flushPendingDeltas(sessionId)

    const insert = this.stmt(
      `INSERT INTO events (session_id, seq, timestamp, event_type, payload)
       VALUES (?, ?, ?, ?, ?)`,
    )

    // Multi-process safety: another openfox instance may have taken our
    // computed seq between the cached/MAX read and the INSERT. Probe forward.
    let seq = this.allocateNextSeq(sessionId)
    // Externalised snapshot write: move the messages into their own rows and
    // shrink the event payload. Computed before the INSERT so both writes use
    // the same object, and so the caller still receives the full snapshot.
    const serialized = this.serializeEventData(sessionId, seq, event)
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const writeTx = this.db.transaction(() => {
          insert.run(sessionId, seq, timestamp, event.type, serialized.payload)
          if (serialized.externalMessages) {
            this.externalizeSnapshotMessagesInTx(sessionId, seq, serialized.externalMessages)
          }
        })
        writeTx()
        this.nextSeqCache.set(sessionId, seq + 1)
        break
      } catch (error) {
        if (!isUniqueConstraintError(error) || attempt === 99) throw error
        seq++
        this.nextSeqCache.delete(sessionId)
      }
    }

    this.invalidateSessionCache(sessionId, event.type)

    this.recordPromptIfApplicable(sessionId, event, timestamp)

    const stored: StoredEvent = {
      seq,
      timestamp,
      sessionId,
      type: event.type,
      data: event.data,
    }

    this.notifySubscribers(sessionId, stored)

    // Any event appended for a session is proof its turn is making progress:
    // feed the idle watchdog so a long-but-working turn is never aborted.
    touchActiveTurn(sessionId, timestamp)

    return stored
  }

  /**
   * Serialise event data for storage, externalising snapshot messages.
   *
   * The stored payload keeps everything except `messages`, which move to
   * `snapshot_messages` (plus a `messagesExternalized` marker). The in-memory
   * `event.data` is never mutated, so subscribers and the caller still see the
   * full snapshot. Legacy snapshots are untouched — they keep inline messages
   * and remain readable.
   */
  private serializeEventData(
    _sessionId: string,
    _seq: number,
    event: TurnEvent,
  ): { payload: string; externalMessages?: unknown[] } {
    if (event.type !== 'turn.snapshot') {
      return { payload: JSON.stringify(event.data) }
    }
    const data = event.data as { messages?: unknown[] }
    const messages = data.messages
    if (!Array.isArray(messages) || messages.length === 0) {
      return { payload: JSON.stringify(event.data) }
    }
    const { messages: _omitted, ...rest } = data as { messages?: unknown[] } & Record<string, unknown>
    return {
      payload: JSON.stringify({ ...rest, messages: [], messagesExternalized: true }),
      externalMessages: messages,
    }
  }

  /**
   * Append multiple events atomically
   */
  appendBatch(sessionId: string, events: TurnEvent[]): StoredEvent[] {
    if (events.length === 0) return []

    this.flushPendingDeltas(sessionId)

    const timestamp = Date.now()

    const insert = this.stmt(
      `INSERT INTO events (session_id, seq, timestamp, event_type, payload)
       VALUES (?, ?, ?, ?, ?)`,
    )

    // Multi-process safety: another openfox instance may have taken part of
    // our seq range between the MAX read and the INSERTs. The transaction
    // rolls back on the first collision; retry the whole batch from the next
    // free slot.
    let baseSeq = this.getNextSeq(sessionId)
    for (let attempt = 0; attempt < 100; attempt++) {
      const results: StoredEvent[] = []
      try {
        const transaction = this.db.transaction(() => {
          let seq = baseSeq
          for (const event of events) {
            const serialized = this.serializeEventData(sessionId, seq, event)
            insert.run(sessionId, seq, timestamp, event.type, serialized.payload)
            if (serialized.externalMessages) {
              this.externalizeSnapshotMessagesInTx(sessionId, seq, serialized.externalMessages)
            }
            const stored: StoredEvent = {
              seq,
              timestamp,
              sessionId,
              type: event.type,
              data: event.data,
            }
            results.push(stored)
            seq++
          }
        })
        transaction()

        this.nextSeqCache.set(sessionId, baseSeq + events.length)
        this.invalidateSessionCache(sessionId)

        // Notify after transaction commits
        for (const stored of results) {
          this.notifySubscribers(sessionId, stored)
        }

        return results
      } catch (error) {
        if (!isUniqueConstraintError(error) || attempt === 99) throw error
        baseSeq++
        this.nextSeqCache.delete(sessionId)
      }
    }

    throw new Error('appendBatch: exhausted retries')
  }

  /**
   * Import events verbatim (used by session import).
   * Preserves original seq and timestamp; rewrites the sessionId.
   * Intended for a fresh session (no existing events for the target id).
   */
  importEvents(sessionId: string, events: StoredEvent[]): StoredEvent[] {
    if (events.length === 0) return []

    const insert = this.db.prepare(
      `INSERT INTO events (session_id, seq, timestamp, event_type, payload)
       VALUES (?, ?, ?, ?, ?)`,
    )

    const transaction = this.db.transaction(() => {
      for (const event of events) {
        // Same storage shape as append(): snapshot messages are externalised,
        // so imported sessions are stored exactly like live ones. Without this
        // a snapshot carrying an `messagesExternalized` marker would be
        // persisted with `messages: []` and no matching rows — losing history.
        const serialized = this.serializeEventData(sessionId, event.seq, {
          type: event.type,
          data: event.data,
        } as TurnEvent)
        insert.run(sessionId, event.seq, event.timestamp, event.type, serialized.payload)
        if (serialized.externalMessages) {
          this.externalizeSnapshotMessages(sessionId, event.seq, serialized.externalMessages)
        }
      }
    })
    transaction()

    this.nextSeqCache.delete(sessionId)
    this.invalidateSessionCache(sessionId)

    const stored: StoredEvent[] = events.map((event) => ({ ...event, sessionId }))
    for (const event of stored) {
      this.notifySubscribers(sessionId, event)
    }
    return stored
  }

  private allocateNextSeq(sessionId: string): number {
    const cached = this.nextSeqCache.get(sessionId)
    if (cached !== undefined) {
      this.nextSeqCache.set(sessionId, cached + 1)
      return cached
    }
    const next = this.getNextSeq(sessionId)
    this.nextSeqCache.set(sessionId, next + 1)
    return next
  }

  private getNextSeq(sessionId: string): number {
    const row = this.stmt(`SELECT MAX(seq) as max_seq FROM events WHERE session_id = ?`).get(sessionId) as
      { max_seq: number | null } | undefined

    return (row?.max_seq ?? 0) + 1
  }

  // --------------------------------------------------------------------------
  // Retrieval
  // --------------------------------------------------------------------------

  /**
   * Get all events for a session, optionally starting from a specific seq
   */
  getEvents(sessionId: string, fromSeq?: number): StoredEvent[] {
    this.flushPendingDeltas(sessionId)
    const rows =
      fromSeq !== undefined
        ? (this.stmt(
            `SELECT e.* FROM events e
             LEFT JOIN tombstones t ON e.session_id = t.session_id AND e.seq = t.seq
             WHERE e.session_id = ? AND e.seq >= ? AND t.seq IS NULL
             ORDER BY e.seq`,
          ).all(sessionId, fromSeq) as EventRow[])
        : (this.stmt(
            `SELECT e.* FROM events e
             LEFT JOIN tombstones t ON e.session_id = t.session_id AND e.seq = t.seq
             WHERE e.session_id = ? AND t.seq IS NULL
             ORDER BY e.seq`,
          ).all(sessionId) as EventRow[])

    return rows.map((row) => this.rowToStoredEvent(row))
  }

  /**
   * Soft-delete (tombstone) events by sequence number.
   * Tombstoned events are hidden from getEvents but remain in the database.
   *
   * @param sessionId - The session ID
   * @param seqs - Array of sequence numbers to tombstone
   * @returns The number of events tombstoned
   */
  tombstoneEvents(sessionId: string, seqs: number[]): number {
    if (seqs.length === 0) return 0
    this.flushPendingDeltas(sessionId)

    const timestamp = Date.now()
    const insert = this.stmt(
      `INSERT OR IGNORE INTO tombstones (session_id, seq, timestamp)
       VALUES (?, ?, ?)`,
    )

    let count = 0
    const transaction = this.db.transaction(() => {
      for (const seq of seqs) {
        const result = insert.run(sessionId, seq, timestamp)
        count += result.changes as number
      }
    })

    transaction()
    return count
  }

  /**
   * Update the payload of an existing event in-place.
   * Used to persist enriched data (e.g., vision fallback descriptions) back to the store.
   */
  updateEventPayload(sessionId: string, seq: number, data: unknown): void {
    this.flushPendingDeltas(sessionId)
    this.stmt(`UPDATE events SET payload = ? WHERE session_id = ? AND seq = ?`).run(
      JSON.stringify(data),
      sessionId,
      seq,
    )
    this.invalidateSessionCache(sessionId)
  }

  /**
   * Get the latest sequence number for a session
   */
  getLatestSeq(sessionId: string): number | undefined {
    this.flushPendingDeltas(sessionId)
    const row = this.stmt(`SELECT MAX(seq) as max_seq FROM events WHERE session_id = ?`).get(sessionId) as
      { max_seq: number | null } | undefined

    return row?.max_seq ?? undefined
  }

  /**
   * Get the latest snapshot event for a session
   */
  getLatestSnapshot(sessionId: string): StoredEvent<Extract<TurnEvent, { type: 'turn.snapshot' }>> | undefined {
    const cached = this.snapshotCache.get(sessionId)
    if (cached) {
      return cached.stored as StoredEvent<Extract<TurnEvent, { type: 'turn.snapshot' }>>
    }

    const row = this.db
      .prepare(
        `SELECT * FROM events 
         WHERE session_id = ? AND event_type = 'turn.snapshot' 
         ORDER BY seq DESC LIMIT 1`,
      )
      .get(sessionId) as EventRow | undefined

    if (!row) return undefined

    const stored = this.rowToStoredEvent(row) as StoredEvent<Extract<TurnEvent, { type: 'turn.snapshot' }>>
    this.cacheSnapshot(sessionId, stored, row.payload.length)
    return stored
  }

  /**
   * Re-attach externally stored snapshot messages.
   *
   * A snapshot written after externalisation carries `messages: []` plus a
   * marker; its messages are rows in `snapshot_messages`. Legacy snapshots
   * carry inline messages and are returned untouched, so both shapes reach
   * every consumer identically. This is the ONLY place that needs to know.
   */
  private hydrateExternalizedSnapshotMessages(stored: StoredEvent): void {
    const data = stored.data as { messages?: unknown[]; messagesExternalized?: boolean }
    if (!data.messagesExternalized) return
    try {
      const rows = this.db
        .prepare(
          `SELECT payload FROM snapshot_messages
           WHERE session_id = ? AND snapshot_seq = ?
           ORDER BY position`,
        )
        .all(stored.sessionId, stored.seq) as Array<{ payload: string }>
      data.messages = rows.map((row) => JSON.parse(row.payload))
    } catch {
      // Table missing — leave messages as-is (empty); the caller degrades.
    }
  }

  /**
   * Load the latest snapshot with only its last `maxMessages` messages hydrated
   * (when stored externally in `snapshot_messages`). Avoids reading and
   * JSON-parsing tens of MB of older messages when the UI only renders a tail.
   */
  getEventsSinceSnapshotTail(
    sessionId: string,
    maxMessages: number,
  ): { snapshot: SessionSnapshot | undefined; events: StoredEvent[]; totalSnapshotMessages: number } {
    this.flushPendingDeltas(sessionId)
    const cached = this.snapshotCache.get(sessionId)
    if (cached) {
      const snap = cached.stored.data as SessionSnapshot
      const events = this.getEvents(sessionId, cached.stored.seq + 1)
      return { snapshot: snap, events, totalSnapshotMessages: snap.messages.length }
    }

    const tailKey = `${sessionId}\0${maxMessages}`
    const cachedTail = this.tailSnapshotCache.get(tailKey)
    if (cachedTail) {
      const events = this.getEvents(sessionId, cachedTail.seq + 1)
      return {
        snapshot: cachedTail.snapshot,
        events,
        totalSnapshotMessages: cachedTail.totalSnapshotMessages,
      }
    }

    const row = this.stmt(
      `SELECT * FROM events
       WHERE session_id = ? AND event_type = 'turn.snapshot'
       ORDER BY seq DESC LIMIT 1`,
    ).get(sessionId) as EventRow | undefined

    if (!row) {
      return { snapshot: undefined, events: this.getEvents(sessionId), totalSnapshotMessages: 0 }
    }

    const data = JSON.parse(row.payload) as SessionSnapshot & { messagesExternalized?: boolean }
    let totalSnapshotMessages = Array.isArray(data.messages) ? data.messages.length : 0
    let hydratedBytes = row.payload.length

    if (data.messagesExternalized) {
      try {
        const countRow = this.stmt(
          `SELECT COUNT(*) AS cnt FROM snapshot_messages WHERE session_id = ? AND snapshot_seq = ?`,
        ).get(sessionId, row.seq) as { cnt: number } | undefined
        totalSnapshotMessages = countRow?.cnt ?? 0

        const tailRows =
          maxMessages > 0
            ? (this.stmt(
                `SELECT payload FROM snapshot_messages
                 WHERE session_id = ? AND snapshot_seq = ?
                 ORDER BY position DESC LIMIT ?`,
              ).all(sessionId, row.seq, maxMessages) as Array<{ payload: string }>)
            : (this.stmt(
                `SELECT payload FROM snapshot_messages
                 WHERE session_id = ? AND snapshot_seq = ?
                 ORDER BY position`,
              ).all(sessionId, row.seq) as Array<{ payload: string }>)

        const ordered = maxMessages > 0 ? tailRows.reverse() : tailRows
        for (const r of ordered) hydratedBytes += r.payload.length
        data.messages = ordered.map((r) => JSON.parse(r.payload) as SnapshotMessage)
      } catch {
        // Table missing — degrade gracefully
      }
    }

    this.cacheTailSnapshot(tailKey, {
      snapshot: data,
      totalSnapshotMessages,
      seq: row.seq,
      bytes: hydratedBytes,
    })

    const events = this.getEvents(sessionId, row.seq + 1)
    return { snapshot: data, events, totalSnapshotMessages }
  }

  private cacheTailSnapshot(
    key: string,
    entry: { snapshot: SessionSnapshot; totalSnapshotMessages: number; seq: number; bytes: number },
  ): void {
    if (entry.bytes > EventStore.TAIL_CACHE_MAX_BYTES) return
    const existing = this.tailSnapshotCache.get(key)
    if (existing) {
      this.tailSnapshotCacheBytes -= existing.bytes
    }
    this.tailSnapshotCache.set(key, entry)
    this.tailSnapshotCacheBytes += entry.bytes

    while (
      this.tailSnapshotCache.size > EventStore.TAIL_CACHE_MAX_ENTRIES ||
      this.tailSnapshotCacheBytes > EventStore.TAIL_CACHE_MAX_BYTES
    ) {
      const oldestKey = this.tailSnapshotCache.keys().next().value
      if (oldestKey === undefined || oldestKey === key) break
      const oldest = this.tailSnapshotCache.get(oldestKey)
      if (oldest) this.tailSnapshotCacheBytes -= oldest.bytes
      this.tailSnapshotCache.delete(oldestKey)
    }
  }

  /** Persist a snapshot's messages into their own rows within an active transaction. */
  private externalizeSnapshotMessagesInTx(sessionId: string, snapshotSeq: number, messages: unknown[]): void {
    if (messages.length === 0) return
    const insert = this.stmt(
      `INSERT OR REPLACE INTO snapshot_messages (session_id, snapshot_seq, position, payload)
       VALUES (?, ?, ?, ?)`,
    )
    messages.forEach((message, position) => {
      insert.run(sessionId, snapshotSeq, position, JSON.stringify(message))
    })
  }

  /** Persist a snapshot's messages into their own rows (idempotent per seq). */
  private externalizeSnapshotMessages(sessionId: string, snapshotSeq: number, messages: unknown[]): void {
    if (messages.length === 0) return
    const transaction = this.db.transaction(() => {
      this.externalizeSnapshotMessagesInTx(sessionId, snapshotSeq, messages)
    })
    transaction()
  }

  private cacheSnapshot(sessionId: string, stored: StoredEvent, bytes: number): void {
    const existing = this.snapshotCache.get(sessionId)
    if (existing) {
      this.snapshotCacheBytes -= existing.bytes
    }
    this.snapshotCache.set(sessionId, { stored, bytes })
    this.snapshotCacheBytes += bytes

    while (
      this.snapshotCache.size > EventStore.SNAPSHOT_CACHE_MAX_ENTRIES ||
      this.snapshotCacheBytes > EventStore.SNAPSHOT_CACHE_MAX_BYTES
    ) {
      const oldestKey = this.snapshotCache.keys().next().value
      if (oldestKey === undefined || oldestKey === sessionId) break
      const oldest = this.snapshotCache.get(oldestKey)
      if (oldest) {
        this.snapshotCacheBytes -= oldest.bytes
      }
      this.snapshotCache.delete(oldestKey)
    }
  }

  /**
   * Mirror real user prompts into `session_prompts` so the sidebar list never
   * has to touch snapshots.
   *
   * Two sources, both cheap on the append path because the event data is
   * already a live JS object (no JSON.parse):
   *  - `message.start` that is a genuine user prompt (the streaming case)
   *  - `turn.snapshot`, whose embedded messages carry prompts that never had a
   *    surviving `message.start` row (imported sessions, history predating this
   *    index, events purged by cleanupOldEvents).
   */
  private recordPromptIfApplicable(sessionId: string, event: TurnEvent, timestamp: number): void {
    try {
      if (event.type === 'message.start') {
        const data = event.data as {
          messageId?: string
          role?: string
          content?: string
          isSystemGenerated?: boolean
          messageKind?: string
          subAgentType?: string
          timestamp?: number
        }
        if (data.role !== 'user') return
        if (data.isSystemGenerated || data.messageKind || data.subAgentType) return
        if (!data.messageId) return
        this.stmt(
          `INSERT OR REPLACE INTO session_prompts (session_id, message_id, content, timestamp) VALUES (?, ?, ?, ?)`,
        ).run(sessionId, data.messageId, data.content ?? '', timestamp)
        return
      }

      if (event.type === 'turn.snapshot') {
        const snapshot = event.data as {
          messages?: Array<{
            id?: string
            role?: string
            content?: string
            timestamp?: number
            isSystemGenerated?: boolean
            messageKind?: string
            subAgentType?: string
          }>
        }
        const messages = snapshot.messages ?? []
        if (messages.length === 0) return
        const insert = this.stmt(
          `INSERT OR REPLACE INTO session_prompts (session_id, message_id, content, timestamp) VALUES (?, ?, ?, ?)`,
        )
        const tx = this.db.transaction(() => {
          for (const msg of messages) {
            if (msg.role !== 'user') continue
            if (msg.isSystemGenerated || msg.messageKind || msg.subAgentType) continue
            if (!msg.id) continue
            insert.run(sessionId, msg.id, msg.content ?? '', Number(msg.timestamp ?? timestamp))
          }
        })
        tx()
      }
    } catch {
      // Table missing (partial schema) — non-critical, list degrades gracefully.
    }
  }

  /**
   * Drop the parsed-snapshot / prompts caches for a session.
   *
   * `eventType` lets the streaming hot path stay cheap: `message.delta` and
   * `message.thinking` arrive once per token and never change the snapshot row
   * itself (a snapshot is only written by `turn.snapshot`, and the prompts
   * cache only derives from `message.start`). Dropping the multi-MB parsed
   * snapshot on every token made the next read re-parse it — that was the
   * dominant cost of streaming. Callers with no event type invalidate both.
   */
  private invalidateSessionCache(sessionId: string, eventType?: TurnEvent['type']): void {
    const snapshotAffected = eventType === undefined || eventType === 'turn.snapshot'
    const promptsAffected = eventType === undefined || eventType === 'message.start' || eventType === 'turn.snapshot'

    if (snapshotAffected) {
      const entry = this.snapshotCache.get(sessionId)
      if (entry) {
        this.snapshotCacheBytes -= entry.bytes
        this.snapshotCache.delete(sessionId)
      }
      const prefix = `${sessionId}\0`
      for (const [key, tailEntry] of this.tailSnapshotCache) {
        if (key.startsWith(prefix)) {
          this.tailSnapshotCacheBytes -= tailEntry.bytes
          this.tailSnapshotCache.delete(key)
        }
      }
    }
    if (promptsAffected) this.promptsCache.delete(sessionId)
  }

  private clearSnapshotCache(): void {
    this.snapshotCache.clear()
    this.snapshotCacheBytes = 0
    this.tailSnapshotCache.clear()
    this.tailSnapshotCacheBytes = 0
    this.promptsCache.clear()
  }

  /**
   * Get the most recent real user prompts for a session, cached in memory.
   *
   * Backed by the `session_prompts` table (written on append, backfilled from
   * the event log at schema creation), so this is a single indexed query —
   * never a snapshot read. Reconstructing prompts from the snapshot made the
   * `/api/sessions` full-corpus scan take ~5s on a 2GB database.
   */
  getRecentUserPrompts(sessionId: string, limit: number): Array<{ id: string; content: string; timestamp: string }> {
    const cached = this.promptsCache.get(sessionId)
    if (cached) {
      return cached.slice(0, limit)
    }

    let prompts: Array<{ id: string; content: string; timestamp: string }>
    try {
      const rows = this.db
        .prepare(
          `SELECT message_id AS id, content, timestamp
           FROM session_prompts
           WHERE session_id = ?
           ORDER BY timestamp DESC
           LIMIT ?`,
        )
        .all(sessionId, EventStore.PROMPTS_QUERY_LIMIT) as Array<{
        id: string
        content: string
        timestamp: number
      }>
      prompts = rows.map((row) => ({
        id: row.id,
        content: row.content,
        timestamp: new Date(row.timestamp).toISOString(),
      }))
    } catch {
      // Table missing (partial schema) — no prompts rather than a failure.
      prompts = []
    }

    this.promptsCache.set(sessionId, prompts)
    if (this.promptsCache.size > EventStore.PROMPTS_CACHE_MAX_ENTRIES) {
      const oldestKey = this.promptsCache.keys().next().value
      if (oldestKey !== undefined) this.promptsCache.delete(oldestKey)
    }
    return prompts.slice(0, limit)
  }

  /** Seed the prompts cache with the result of a lazy backfill. */
  setRecentUserPrompts(sessionId: string, prompts: Array<{ id: string; content: string; timestamp: string }>): void {
    this.promptsCache.set(sessionId, prompts)
  }

  /**
   * Get prompts straight from the event log for one session, bypassing the
   * memoised index. Used as the lazy-backfill fallback so a not-yet-indexed
   * session is never reported as having no prompts.
   */
  readPromptsFromEvents(sessionId: string, limit: number): Array<{ id: string; content: string; timestamp: string }> {
    const promptMap = new Map<string, { id: string; content: string; timestamp: string }>()
    try {
      const snapshotRow = this.db
        .prepare(
          `SELECT payload FROM events WHERE session_id = ? AND event_type = 'turn.snapshot'
           ORDER BY seq DESC LIMIT 1`,
        )
        .get(sessionId) as { payload: string } | undefined
      if (snapshotRow) {
        const parsed = JSON.parse(snapshotRow.payload) as { messages?: Array<Record<string, unknown>> }
        for (const msg of parsed.messages ?? []) {
          const ok = msg['role'] === 'user' && !msg['isSystemGenerated'] && !msg['messageKind'] && !msg['subAgentType']
          if (!ok || !msg['id']) continue
          promptMap.set(String(msg['id']), {
            id: String(msg['id']),
            content: String(msg['content'] ?? ''),
            timestamp: new Date(Number(msg['timestamp'] ?? 0)).toISOString(),
          })
        }
      }
      const rows = this.db
        .prepare(
          `SELECT timestamp AS ts, payload AS payload FROM events
           WHERE session_id = ? AND event_type = 'message.start'
             AND json_extract(payload, '$.role') = 'user'
             AND json_extract(payload, '$.isSystemGenerated') IS NULL
             AND json_extract(payload, '$.messageKind') IS NULL
             AND json_extract(payload, '$.subAgentType') IS NULL
           ORDER BY timestamp DESC LIMIT ?`,
        )
        .all(sessionId, EventStore.PROMPTS_QUERY_LIMIT) as Array<{ ts: number; payload: string }>
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.payload) as { messageId?: string; content?: string }
          if (!parsed.messageId) continue
          promptMap.set(parsed.messageId, {
            id: parsed.messageId,
            content: parsed.content ?? '',
            timestamp: new Date(row.ts).toISOString(),
          })
        } catch {
          // skip corrupt event
        }
      }
    } catch {
      return []
    }
    return [...promptMap.values()]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, limit)
  }

  /**
   * Get the latest snapshot and all events since it
   * This is the primary method for loading a session efficiently
   */
  getEventsSinceSnapshot(sessionId: string): { snapshot: SessionSnapshot | undefined; events: StoredEvent[] } {
    const snapshotEvent = this.getLatestSnapshot(sessionId)

    if (!snapshotEvent) {
      // No snapshot, return all events
      return {
        snapshot: undefined,
        events: this.getEvents(sessionId),
      }
    }

    // Get events AFTER the snapshot (seq > snapshotEvent.seq)
    const events = this.getEvents(sessionId, snapshotEvent.seq + 1)

    return {
      snapshot: snapshotEvent.data,
      events,
    }
  }

  /**
   * Get ALL events for a session, including synthetic events reconstructed
   * from the latest snapshot's messages. This provides a unified view of the
   * full event history even after cleanupOldEvents has deleted raw events.
   *
   * Synthetic events have seq=0 and are reconstructed as message.start +
   * message.done pairs from snapshot messages. Real events since the snapshot
   * keep their original seq numbers.
   */
  getAllEvents(sessionId: string): StoredEvent[] {
    const { snapshot, events } = this.getEventsSinceSnapshot(sessionId)

    if (!snapshot) {
      return events
    }

    // Reconstruct synthetic events from snapshot messages
    const syntheticEvents: StoredEvent[] = []
    for (const msg of snapshot.messages) {
      syntheticEvents.push({
        seq: 0,
        timestamp: msg.timestamp,
        sessionId,
        type: 'message.start',
        data: {
          messageId: msg.id,
          role: msg.role as 'user' | 'assistant' | 'system',
          content: msg.content,
          ...(msg.contextWindowId !== undefined && { contextWindowId: msg.contextWindowId }),
          ...(msg.isSystemGenerated !== undefined && { isSystemGenerated: msg.isSystemGenerated }),
          ...(msg.messageKind !== undefined && { messageKind: msg.messageKind }),
          ...(msg.metadata !== undefined && { metadata: msg.metadata }),
          ...(msg.subAgentId !== undefined && { subAgentId: msg.subAgentId }),
          ...(msg.subAgentType !== undefined && { subAgentType: msg.subAgentType }),
          ...(msg.isCompactionSummary !== undefined && { isCompactionSummary: msg.isCompactionSummary }),
          ...(msg.attachments !== undefined && { attachments: msg.attachments }),
        },
      })
      syntheticEvents.push({
        seq: 0,
        timestamp: msg.timestamp,
        sessionId,
        type: 'message.done',
        data: { messageId: msg.id },
      })
    }

    // Combine synthetic + real events, sorted by timestamp then seq
    return [...syntheticEvents, ...events].sort((a, b) => {
      const tsDiff = a.timestamp - b.timestamp
      if (tsDiff !== 0) return tsDiff
      return a.seq - b.seq
    })
  }

  /**
   * Materialise a stored row.
   *
   * Every read path goes through here, so this is where externalised snapshot
   * messages are re-attached. A snapshot written after externalisation stores
   * `messages: []` plus a marker; its real messages live in `snapshot_messages`.
   * Legacy snapshots carry inline messages and pass through untouched — both
   * shapes are indistinguishable to callers.
   */
  private rowToStoredEvent(row: EventRow): StoredEvent {
    const data = JSON.parse(row.payload) as StoredEvent['data']
    const stored: StoredEvent = {
      seq: row.seq,
      timestamp: row.timestamp,
      sessionId: row.session_id,
      type: row.event_type as TurnEvent['type'],
      data,
    }
    if ((data as { messagesExternalized?: boolean }).messagesExternalized) {
      this.hydrateExternalizedSnapshotMessages(stored)
    }
    return stored
  }

  // --------------------------------------------------------------------------
  // Subscriptions
  // --------------------------------------------------------------------------

  /**
   * Subscribe to events for a session
   * Optionally replay events from a specific seq
   *
   * Returns an async iterator that yields events and an unsubscribe function
   */
  subscribe(
    sessionId: string,
    fromSeq?: number,
  ): { iterator: AsyncIterableIterator<StoredEvent>; unsubscribe: () => void } {
    const state = createIteratorState()

    const subscriber = createSubscriber(state, { sessionId }) as Subscriber

    let sessionSubs = this.subscribers.get(sessionId)
    if (!sessionSubs) {
      sessionSubs = new Set()
      this.subscribers.set(sessionId, sessionSubs)
    }
    sessionSubs.add(subscriber)

    if (fromSeq !== undefined) {
      const replayEvents = this.getEvents(sessionId, fromSeq)
      state.queue.push(...replayEvents)
    }

    const unsubscribe = () => {
      subscriber.closed = true
      state.closeIterator()
      sessionSubs?.delete(subscriber)
    }

    return { iterator: createEventIterator(state, subscriber), unsubscribe }
  }

  private notifySubscribers(sessionId: string, event: StoredEvent): void {
    // Notify session-specific subscribers
    const sessionSubs = this.subscribers.get(sessionId)
    if (sessionSubs) {
      const subscribersCopy = Array.from(sessionSubs)
      for (const subscriber of subscribersCopy) {
        if (!subscriber.closed) {
          subscriber.callback(event)
        }
      }
    }

    // Notify global subscribers (receives matching events only when filtered)
    if (this.globalSubscribers.size === 0) return
    for (const subscriber of this.globalSubscribers.values()) {
      if (subscriber.closed) continue
      if (subscriber.filter && !subscriber.filter(sessionId)) continue
      subscriber.callback(event)
    }
  }

  /**
   * Subscribe to ALL events across ALL sessions.
   * Unlike subscribe() which is session-specific, this receives every event
   * matching the optional `filter` predicate (so WS tabs viewing one session
   * are not woken up by streaming deltas from unrelated sessions).
   *
   * Returns an async iterator that yields events and an unsubscribe function
   */
  subscribeAll(filter?: (sessionId: string) => boolean): {
    iterator: AsyncIterableIterator<StoredEvent>
    unsubscribe: () => void
  } {
    const state = createIteratorState()
    const wsId = ++this.globalSubscriberIdCounter

    const subscriber = createSubscriber(state, { wsId }) as GlobalSubscriber
    if (filter) subscriber.filter = filter

    this.globalSubscribers.set(wsId, subscriber)

    const unsubscribe = () => {
      subscriber.closed = true
      state.closeIterator()
      this.globalSubscribers.delete(wsId)
    }

    return { iterator: createEventIterator(state, subscriber), unsubscribe }
  }

  // --------------------------------------------------------------------------
  // Cleanup
  // --------------------------------------------------------------------------

  /**
   * Delete all events for a session
   */
  deleteSession(sessionId: string): void {
    this.pendingDeltas.delete(sessionId)
    this.nextSeqCache.delete(sessionId)
    this.stmt(`DELETE FROM events WHERE session_id = ?`).run(sessionId)
    try {
      this.stmt(`DELETE FROM snapshot_messages WHERE session_id = ?`).run(sessionId)
    } catch {
      // Table absent (partial schema) — events are the source of truth.
    }
    try {
      this.stmt(`DELETE FROM session_prompts WHERE session_id = ?`).run(sessionId)
    } catch {
      // Prompt index absent (partial schema) — events are the source of truth.
    }
    this.invalidateSessionCache(sessionId)

    // Close all subscribers for this session
    const sessionSubs = this.subscribers.get(sessionId)
    if (sessionSubs) {
      for (const subscriber of sessionSubs) {
        subscriber.closed = true
        subscriber.close() // Resolve any pending next() calls
      }
      this.subscribers.delete(sessionId)
    }
  }

  /**
   * Delete all events up to (and including) a given sequence number.
   * This is used to clean up events that are now contained in a snapshot.
   *
   * @param sessionId - The session ID
   * @param upToSeq - The sequence number to delete up to (inclusive)
   * @returns The number of events deleted
   */
  deleteEventsUpToSeq(sessionId: string, upToSeq: number): number {
    this.flushPendingDeltas(sessionId)
    const result = this.stmt(`DELETE FROM events WHERE session_id = ? AND seq <= ?`).run(sessionId, upToSeq)
    this.nextSeqCache.delete(sessionId)
    this.invalidateSessionCache(sessionId)

    return result.changes as number
  }

  /**
   * Delete all events after a given sequence number (exclusive).
   * Retains session.initialized (seq 1) and any events at/below fromSeq.
   * Used when truncating session history.
   *
   * @param sessionId - The session ID
   * @param fromSeq - Events with seq > fromSeq will be deleted
   * @returns The number of events deleted
   */
  deleteEventsAfterSeq(sessionId: string, fromSeq: number): number {
    this.flushPendingDeltas(sessionId)
    const result = this.stmt(`DELETE FROM events WHERE session_id = ? AND seq > ?`).run(sessionId, fromSeq)
    this.nextSeqCache.delete(sessionId)
    this.invalidateSessionCache(sessionId)

    return result.changes as number
  }

  /**
   * Clean up old events, keeping only:
   * - session.initialized event (seq 1)
   * - All snapshot events
   * - State-changing events (criteria.set, criterion.updated, mode.changed, phase.changed, context.state, etc.)
   * - Events after the latest snapshot (current window)
   *
   * This is the recommended cleanup method that preserves all snapshots and state.
   *
   * @param sessionId - The session ID
   * @returns The number of events deleted
   */
  cleanupOldEvents(sessionId: string): number {
    this.flushPendingDeltas(sessionId)
    // Get the latest snapshot sequence
    const latestSnapshotSeq = this.getLatestSnapshotSeq(sessionId)

    if (latestSnapshotSeq === 0) {
      // No snapshots yet, nothing to clean up
      return 0
    }

    // Delete all events before the latest snapshot, except:
    // - seq 1 (session.initialized)
    // - State-changing events that define session state
    // Old snapshots are also deleted — the latest snapshot is always a
    // superset of all previous ones (messages are cumulative).
    const result = this.db
      .prepare(
        `
        DELETE FROM events
        WHERE session_id = ? AND seq > 1 AND seq < ?
        AND event_type NOT IN (
          'criteria.set',
          'criterion.updated',
          'mode.changed',
          'phase.changed',
          'todo.updated',
          'context.state',
          'metadata.set'
        )
      `,
      )
      .run(sessionId, latestSnapshotSeq)

    // Old snapshots are gone now; drop the messages externalised for them so
    // the table tracks only live snapshots.
    try {
      this.db
        .prepare(`DELETE FROM snapshot_messages WHERE session_id = ? AND snapshot_seq <> ?`)
        .run(sessionId, latestSnapshotSeq)
    } catch {
      // Table absent — nothing externalised.
    }

    this.invalidateSessionCache(sessionId)

    return result.changes as number
  }

  /**
   * One-time storage optimization: delete old snapshots across all sessions.
   * Safe to run multiple times (idempotent).
   */
  optimizeStorage(): { deletedSnapshots: number } {
    this.flushAllPendingDeltas()
    // Single grouped MAX(seq) pass instead of correlated subquery per snapshot row.
    const deleteResult = this.db
      .prepare(
        `
        DELETE FROM events
        WHERE event_type = 'turn.snapshot'
        AND EXISTS (
          SELECT 1 FROM (
            SELECT session_id, MAX(seq) AS max_seq
            FROM events
            WHERE event_type = 'turn.snapshot'
            GROUP BY session_id
          ) latest
          WHERE latest.session_id = events.session_id
            AND events.seq < latest.max_seq
        )
      `,
      )
      .run()

    // Purge externalised messages whose parent snapshot no longer exists.
    try {
      this.db
        .prepare(
          `DELETE FROM snapshot_messages
           WHERE NOT EXISTS (
             SELECT 1 FROM events e
             WHERE e.session_id = snapshot_messages.session_id
               AND e.seq = snapshot_messages.snapshot_seq
               AND e.event_type = 'turn.snapshot'
           )`,
        )
        .run()
    } catch {
      // Table absent — nothing externalised.
    }

    this.clearSnapshotCache()

    return { deletedSnapshots: deleteResult.changes as number }
  }

  /**
   * Get the latest snapshot sequence number for a session
   * @returns The sequence number of the latest snapshot, or 0 if none
   */
  getLatestSnapshotSeq(sessionId: string): number {
    const row = this.db
      .prepare(
        `
        SELECT seq FROM events 
        WHERE session_id = ? AND event_type = 'turn.snapshot' 
        ORDER BY seq DESC LIMIT 1
      `,
      )
      .get(sessionId) as { seq: number } | undefined

    return row?.seq ?? 0
  }

  /**
   * Consolidate orphaned events into a new snapshot and delete raw events.
   * Uses transaction to ensure atomicity.
   * @returns Object with snapshotSeq and deletedCount, or null if no events to consolidate
   */
  consolidateSession(sessionId: string): { snapshotSeq: number; deletedCount: number } | null {
    this.flushPendingDeltas(sessionId)
    const transaction = this.db.transaction(() => {
      const events = this.getEvents(sessionId)
      if (events.length === 0) return null

      const latestSnapshot = [...events].reverse().find((e) => e.type === 'turn.snapshot')
      const eventsAfterSnapshot = events.filter((e) => e.seq > (latestSnapshot?.seq ?? 0))

      if (eventsAfterSnapshot.length === 0) return null

      const initEvent = events.find((e) => e.type === 'session.initialized')
      const initialWindowId =
        initEvent && typeof initEvent.data === 'object' && 'contextWindowId' in initEvent.data
          ? (initEvent.data as { contextWindowId: string }).contextWindowId
          : 'legacy-window-1'

      const latestSeq = events[events.length - 1]!.seq

      const snapshotMessages =
        latestSnapshot?.data && typeof latestSnapshot.data === 'object' && 'messages' in latestSnapshot.data
          ? (latestSnapshot.data as { messages: SnapshotMessage[] }).messages
          : []

      const foldedState = foldSessionState(events, initialWindowId, 200000, snapshotMessages)
      const newSnapshot = buildSnapshot(foldedState, latestSeq)

      const deleteResult = this.db
        .prepare(
          `
        DELETE FROM events 
        WHERE session_id = ? AND seq <= ?
        AND event_type != 'session.initialized'
      `,
        )
        .run(sessionId, latestSeq)

      const snapshotEvent = this.append(sessionId, {
        type: 'turn.snapshot',
        data: newSnapshot,
      })

      return {
        snapshotSeq: snapshotEvent.seq,
        deletedCount: deleteResult.changes as number,
      }
    })

    try {
      return transaction()
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error))
      // FK errors mean the session was deleted - nothing to consolidate
      const errnoError = error as NodeJS.ErrnoException
      const isFkError = errnoError.code === 'SQLITE_CONSTRAINT_FOREIGNKEY'
      if (isFkError || err.message.includes('FOREIGN KEY constraint failed')) {
        logger.debug('Session no longer exists during consolidation', { sessionId })
        return null
      }
      logger.error('Failed to consolidate session', { sessionId, error: err.message, stack: err.stack })
      return null
    }
  }

  /**
   * Find session IDs that have orphaned events (events after latest snapshot)
   * and are not currently running.
   */
  findOrphanedSessions(): string[] {
    this.flushAllPendingDeltas()
    const cutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString()
    logger.debug('Looking for orphaned sessions', { cutoff })

    // Single SQL pass instead of 3 queries per idle session.
    const rows = this.db
      .prepare(
        `
      SELECT s.id
      FROM sessions s
      JOIN (
        SELECT session_id, MAX(seq) AS snap_seq
        FROM events
        WHERE event_type = 'turn.snapshot'
        GROUP BY session_id
      ) snap ON snap.session_id = s.id
      WHERE s.is_running = 0
        AND s.updated_at < ?
        AND EXISTS (
          SELECT 1 FROM events e
          WHERE e.session_id = s.id AND e.seq > snap.snap_seq
        )
    `,
      )
      .all(cutoff) as Array<{ id: string }>

    const orphaned = rows.map((row) => row.id)
    logger.info('Orphaned sessions found', { count: orphaned.length, ids: orphaned })
    return orphaned
  }

  /**
   * Remove an expired rollback backup (`<db>.pre-de-dup.bak`) once it has aged
   * past the retention window. Best-effort: failures are logged at debug level
   * and never abort the caller (startup or manual migration).
   */
  private pruneExpiredRollbackBackup(): void {
    const dbName = this.db.name
    if (!dbName || dbName === ':memory:') return

    const backupPath = `${dbName}.pre-de-dup.bak`
    try {
      if (!existsSync(backupPath)) return
      const ageMs = Date.now() - statSync(backupPath).mtimeMs
      if (ageMs <= SNAPSHOT_BACKUP_RETENTION_MS) return
      unlinkSync(backupPath)
      logger.info('Pruned expired rollback backup', {
        backupPath,
        ageDays: Math.round(ageMs / (24 * 60 * 60 * 1000)),
      })
    } catch (error) {
      logger.debug('Could not prune expired rollback backup', {
        backupPath,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  /**
   * Rewrite every persisted snapshot with the snapshot streaming
   * de-duplication applied (see trimSnapshotStreamingOutput). Every finished
   * tool call's streaming output is dropped — it is never read again once the
   * call has a result; only pending (in-flight) calls keep their stream.
   *
   * Safe by construction: before the first rewrite it creates a rollback copy
   * of the database (`<db>.pre-de-dup.bak`, only once) — the migration refuses
   * to rewrite if that backup cannot be created. Expired rollback backups are
   * auto-pruned (10-day retention) at the start of every invocation. Idempotent:
   * after a successful run the maintenance flag is set and subsequent runs are
   * a no-op. Returns a report used for the audit trail.
   */
  async migrateSnapshotStreams(): Promise<{
    skipped: boolean
    backupPath: string | null
    scanned: number
    rewritten: number
    droppedStreams: number
    bytesBefore: number
    bytesAfter: number
    kept: { pending: number; samples: Array<{ sessionId: string; tool: string }> }
  }> {
    // Self-maintenance first: expired rollback backups are cleaned up on every
    // invocation, including runs skipped by the flag below.
    this.pruneExpiredRollbackBackup()

    const flag = this.getMaintenanceFlag()
    if (flag === 'true') {
      return {
        skipped: true,
        backupPath: null,
        scanned: 0,
        rewritten: 0,
        droppedStreams: 0,
        bytesBefore: 0,
        bytesAfter: 0,
        kept: { pending: 0, samples: [] },
      }
    }

    // Rollback guarantee: a consistent snapshot of the DB must exist before
    // any in-place rewrite. In-memory databases (tests) are skipped.
    const dbName = this.db.name
    let backupPath: string | null = null
    if (dbName && dbName !== ':memory:') {
      backupPath = `${dbName}.pre-de-dup.bak`
      try {
        if (!existsSync(backupPath)) {
          logger.info('Creating rollback backup before snapshot stream de-dup', { backupPath })
          await this.db.backup(backupPath)
        }
      } catch (error) {
        logger.error('Aborting snapshot stream de-dup: could not create rollback backup', {
          backupPath,
          error: error instanceof Error ? error.message : String(error),
        })
        return {
          skipped: true,
          backupPath: null,
          scanned: 0,
          rewritten: 0,
          droppedStreams: 0,
          bytesBefore: 0,
          bytesAfter: 0,
          kept: { pending: 0, samples: [] },
        }
      }
    }

    const rows = this.db
      .prepare(`SELECT id, session_id, payload FROM events WHERE event_type = 'turn.snapshot'`)
      .all() as Array<{ id: number; session_id: string; payload: string }>

    const update = this.db.prepare(`UPDATE events SET payload = ? WHERE id = ?`)

    const kept: {
      pending: number
      samples: Array<{ sessionId: string; tool: string }>
    } = { pending: 0, samples: [] }

    let rewritten = 0
    let droppedStreams = 0
    let bytesBefore = 0
    let bytesAfter = 0

    this.db.transaction(() => {
      for (const row of rows) {
        bytesBefore += Buffer.byteLength(row.payload)
        let parsed: SessionSnapshot
        try {
          parsed = JSON.parse(row.payload) as SessionSnapshot
        } catch {
          bytesAfter += Buffer.byteLength(row.payload)
          continue
        }

        // Snapshots written after externalisation keep their messages in
        // `snapshot_messages`; re-attach them so this audit sees every stream.
        if ((parsed as { messagesExternalized?: boolean }).messagesExternalized) {
          const hydrated: StoredEvent = {
            seq: 0,
            timestamp: 0,
            sessionId: row.session_id,
            type: 'turn.snapshot',
            data: parsed,
          }
          // The migration query does not select seq; hydrate by session's
          // newest snapshot instead of guessing.
          const seqRow = this.db.prepare(`SELECT seq FROM events WHERE id = ?`).get(row.id) as
            { seq: number } | undefined
          hydrated.seq = seqRow?.seq ?? 0
          this.hydrateExternalizedSnapshotMessages(hydrated)
          parsed = hydrated.data as SessionSnapshot
        }

        // Audit: every retained stream is a pending (in-flight) call — finished
        // calls always drop their stream, which is dead weight in the snapshot.
        let snapshotDropped = 0
        for (const message of parsed.messages ?? []) {
          for (const tc of message.toolCalls ?? []) {
            if (!tc.streamingOutput || tc.streamingOutput.length === 0) continue
            if (tc.result === undefined) {
              kept.pending++
              if (kept.samples.length < 20) {
                kept.samples.push({ sessionId: row.session_id, tool: tc.name })
              }
            } else {
              snapshotDropped++
            }
          }
        }

        if (snapshotDropped === 0) {
          bytesAfter += Buffer.byteLength(row.payload)
          continue
        }

        const { messages, droppedStreams: dropped } = trimSnapshotStreamingOutput(parsed.messages ?? [])
        if (dropped === 0) {
          bytesAfter += Buffer.byteLength(row.payload)
          continue
        }

        // When the messages live in `snapshot_messages`, rewriting only the
        // event payload would leave the redundant streams in place (the payload
        // holds `messages: []`). Persist the trimmed messages first, then keep
        // the payload marker-shaped as before.
        if ((parsed as { messagesExternalized?: boolean }).messagesExternalized) {
          const seqRow = this.db.prepare(`SELECT seq FROM events WHERE id = ?`).get(row.id) as
            { seq: number } | undefined
          if (seqRow) {
            this.db
              .prepare(`DELETE FROM snapshot_messages WHERE session_id = ? AND snapshot_seq = ?`)
              .run(row.session_id, seqRow.seq)
            this.externalizeSnapshotMessages(row.session_id, seqRow.seq, messages)
          }
          rewritten++
          droppedStreams += dropped
          bytesAfter += Buffer.byteLength(row.payload)
          continue
        }

        const next = { ...parsed, messages }
        const nextPayload = JSON.stringify(next)
        update.run(nextPayload, row.id)
        rewritten++
        droppedStreams += dropped
        bytesAfter += Buffer.byteLength(nextPayload)
      }
    })()

    this.setSettingViaDb(SETTINGS_KEYS.MAINTENANCE_SNAPSHOT_STREAMS_MIGRATED, 'true')
    logger.info('Snapshot stream migration complete', {
      scanned: rows.length,
      rewritten,
      droppedStreams,
      keptPending: kept.pending,
      bytesSaved: bytesBefore - bytesAfter,
    })

    return {
      skipped: false,
      backupPath,
      scanned: rows.length,
      rewritten,
      droppedStreams,
      bytesBefore,
      bytesAfter,
      kept,
    }
  }

  /**
   * Read a maintenance flag from the settings table, tolerating databases
   * without that table (e.g. minimal test fixtures).
   */
  private getMaintenanceFlag(): string | null {
    try {
      const row = this.db
        .prepare(`SELECT value FROM settings WHERE key = ?`)
        .get(SETTINGS_KEYS.MAINTENANCE_SNAPSHOT_STREAMS_MIGRATED) as { value: string } | undefined
      return row?.value ?? null
    } catch {
      return null
    }
  }

  /**
   * Upsert a maintenance flag, tolerating databases without the settings table.
   */
  private setSettingViaDb(key: string, value: string): void {
    try {
      const now = new Date().toISOString()
      this.db
        .prepare(
          `INSERT INTO settings (key, value, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        )
        .run(key, value, now)
    } catch {
      // Settings table may not exist in minimal test fixtures
    }
  }

  /**
   * Collapse the WAL into the main database and truncate the file. Safe to
   * call anytime; a no-op when the WAL is empty.
   */
  checkpointWal(): { busy: number; log: number; checkpointed: number } {
    this.flushAllPendingDeltas()
    const result = this.db.pragma('wal_checkpoint(TRUNCATE)') as Array<{
      busy: number
      log: number
      checkpointed: number
    }>
    const summary = result[0] ?? { busy: 0, log: 0, checkpointed: 0 }
    logger.debug('WAL checkpoint', summary)
    return summary
  }
}

// ============================================================================
// Singleton instance (will be initialized with the main database)
// ============================================================================

let eventStoreInstance: EventStore | null = null

// Session IDs that were left running when the server stopped (detected at
// startup). Consumed by the opt-in boot auto-continuation (Settings > Advanced).
let staleRunningSessionIds: string[] = []

export function getStaleRunningSessionIds(): string[] {
  return staleRunningSessionIds
}

export function initEventStore(db: Database.Database): EventStore {
  eventStoreInstance = new EventStore(db)

  // Reset stale running states from previous server runs.
  // Sessions cannot actually be running when server starts - any session
  // that shows as running was interrupted (crash, restart, etc.).
  try {
    db.prepare(`UPDATE sessions SET is_running = 0`).run()
  } catch {
    // Column may not exist in test fixtures without full schema
  }
  resetStaleRunningSessions(eventStoreInstance, db)
  rejectStaleConfirmations(eventStoreInstance, db)

  // Optimize storage: remove old snapshots.
  // Idempotent — fast no-op on already-optimized databases.
  const result = eventStoreInstance.optimizeStorage()
  if (result.deletedSnapshots > 0) {
    logger.info('Storage optimized', result)
  }

  // Snapshot stream de-dup, asynchronously (don't block startup). Automatic
  // and safe: the migration itself creates a rollback backup before its first
  // rewrite and is idempotent afterwards (settings-flag guarded). Only legacy
  // snapshots are touched — future snapshots are already lean via the
  // write-side choke point.
  setImmediate(() => {
    void (async () => {
      try {
        const report = await eventStoreInstance!.migrateSnapshotStreams()
        if (!report.skipped) {
          logger.info('Snapshot stream de-dup (auto)', {
            rewritten: report.rewritten,
            droppedStreams: report.droppedStreams,
            bytesSaved: report.bytesBefore - report.bytesAfter,
            backupPath: report.backupPath,
          })
        }
      } catch (error) {
        logger.warn('Snapshot stream de-dup failed at startup', {
          error: error instanceof Error ? error.message : String(error),
        })
      }
    })()
  })

  // One-time prompt-index backfill (async: ~15s on a 2GB database). Kept off the
  // constructor so startup is never blocked; the list degrades to no prompts
  // until it completes.
  setImmediate(() => {
    try {
      eventStoreInstance!.backfillSessionPrompts()
    } catch (error) {
      logger.warn('Session prompt index backfill failed', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  })

  // Consolidate orphaned sessions asynchronously (one per macrotask so we
  // never block streaming or incoming requests across a large corpus).
  setImmediate(() => {
    try {
      logger.info('Starting orphaned session consolidation')
      const orphanedSessions = eventStoreInstance!.findOrphanedSessions()
      if (orphanedSessions.length === 0) {
        logger.info('No orphaned sessions to consolidate')
        return
      }
      logger.info('Found orphaned sessions to consolidate', { count: orphanedSessions.length })
      let index = 0
      let consolidated = 0
      const step = (): void => {
        if (index >= orphanedSessions.length) {
          logger.info('Sessions consolidated', { consolidated, total: orphanedSessions.length })
          return
        }
        const sessionId = orphanedSessions[index++]!
        try {
          const result = eventStoreInstance!.consolidateSession(sessionId)
          if (result) {
            consolidated++
            logger.debug('Consolidated session', { sessionId, deletedCount: result.deletedCount })
          }
        } catch {
          // Best-effort per session
        }
        setImmediate(step)
      }
      setImmediate(step)
    } catch {
      // Ignore errors during startup consolidation - this is best-effort
    }
  })

  // Collapse the WAL into the main database in the background. A large WAL
  // (e.g. after a bulk write) forces cold reads to walk it; truncating it
  // after startup keeps first queries fast. No-op when the WAL is empty.
  setImmediate(() => {
    try {
      eventStoreInstance!.checkpointWal()
    } catch (error) {
      logger.debug('WAL checkpoint failed at startup', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  })

  return eventStoreInstance
}

/**
 * Find sessions that would fold to isRunning=true and emit running.changed=false
 * to clean up stale running states from server crashes/restarts.
 */
function resetStaleRunningSessions(eventStore: EventStore, db: Database.Database): void {
  // Single query returning each session's latest `running.changed` payload.
  const rows = db
    .prepare(
      `
    SELECT e.session_id, e.payload
    FROM events e
    JOIN (
      SELECT session_id, MAX(seq) AS max_seq
      FROM events
      WHERE event_type = 'running.changed'
      GROUP BY session_id
    ) latest ON latest.session_id = e.session_id AND latest.max_seq = e.seq
  `,
    )
    .all() as Array<{ session_id: string; payload: string }>

  let resetCount = 0
  staleRunningSessionIds = []

  for (const row of rows) {
    try {
      const data = JSON.parse(row.payload) as { isRunning: boolean }
      if (data.isRunning === true) {
        eventStore.append(row.session_id, {
          type: 'running.changed',
          data: { isRunning: false },
        })
        resetCount++
        staleRunningSessionIds.push(row.session_id)
      }
    } catch {
      // Malformed payload — skip
    }
  }

  if (resetCount > 0) {
    logger.info('EventStore reset stale running sessions', { count: resetCount })
  }
}

/**
 * Reject any unresponded path confirmations that survived a server restart.
 * The agent that created them is gone, so they can never be resolved.
 */
function rejectStaleConfirmations(eventStore: EventStore, db: Database.Database): void {
  // Single pass over confirmation events instead of N+1 correlated subqueries.
  const rows = db
    .prepare(
      `
    SELECT session_id, event_type, payload
    FROM events
    WHERE event_type IN ('path.confirmation_pending', 'path.confirmation_responded')
  `,
    )
    .all() as Array<{ session_id: string; event_type: string; payload: string }>

  const responded = new Set<string>()
  const pending: Array<{ sessionId: string; callId: string }> = []

  for (const row of rows) {
    try {
      const data = JSON.parse(row.payload) as { callId?: string }
      if (!data.callId) continue
      const key = `${row.session_id}\0${data.callId}`
      if (row.event_type === 'path.confirmation_responded') {
        responded.add(key)
      } else {
        pending.push({ sessionId: row.session_id, callId: data.callId })
      }
    } catch {
      // Malformed payload — skip
    }
  }

  let rejectedCount = 0
  for (const item of pending) {
    if (responded.has(`${item.sessionId}\0${item.callId}`)) continue
    eventStore.append(item.sessionId, {
      type: 'path.confirmation_responded',
      data: { callId: item.callId, approved: false, alwaysAllow: false },
    })
    rejectedCount++
  }

  if (rejectedCount > 0) {
    logger.info('Rejected stale path confirmations from previous server run', { count: rejectedCount })
  }
}

export function getEventStore(): EventStore {
  if (!eventStoreInstance) {
    throw new Error('EventStore not initialized. Call initEventStore first.')
  }
  return eventStoreInstance
}
