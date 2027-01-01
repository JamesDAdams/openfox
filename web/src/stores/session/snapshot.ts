import type { Message, Session, ContextState, WorkflowExecution, SessionStatsSummary } from '@shared/types.js'
import type { QueuedMessage, PendingQuestionPayload } from '@shared/protocol.js'
import type { PendingPathConfirmation, SessionPane } from './types'

/** REST snapshot shape shared by the session load paths (`GET /api/sessions/:id`). */
export interface SessionSnapshotData {
  session: Session
  messages?: Message[]
  hiddenCount?: number
  sessionStats?: SessionStatsSummary | null
  contextState?: ContextState | null
  /** Per-sub-agent context states folded server-side (survives reloads). */
  subAgentContextStates?: Record<string, ContextState>
  queueState?: QueuedMessage[]
  pendingConfirmations?: PendingPathConfirmation[]
  pendingQuestions?: PendingQuestionPayload[]
  activeWorkflowExecution?: WorkflowExecution | null
}

/**
 * Merge a server snapshot's messages over the live pane feed without dropping
 * or regressing a reply that is still streaming: the buffered message keeps
 * its live object, and any message whose live content/thinking is longer than
 * the snapshot's keeps the live text.
 */
export function mergeSnapshotMessages(
  snapshot: Message[],
  prior: Message[],
  bufferedMessageId: string | null,
): Message[] {
  return snapshot.map((m) => {
    const live = prior.find((pm) => pm.id === m.id)
    if (m.id === bufferedMessageId && live) return live
    if (!live) return m
    const liveContent = live.content ?? ''
    const snapContent = m.content ?? ''
    const liveThinking = live.thinkingContent ?? ''
    const snapThinking = m.thinkingContent ?? ''
    if (liveContent.length <= snapContent.length && liveThinking.length <= snapThinking.length) return m
    const next: Message = { ...m }
    if (liveContent.length > snapContent.length) next.content = liveContent
    if (liveThinking.length > snapThinking.length) next.thinkingContent = liveThinking
    return next
  })
}

/** Per-run context states retained client-side (mirrors the server-side fold cap). */
const MAX_SUB_AGENT_CONTEXT_STATES = 50

/**
 * Merge two per-sub-agent context maps, later entries winning, keeping only the
 * most recent runs. Runs are recorded in chronological order, so the oldest
 * keys are dropped first — an unbounded map would otherwise grow for the life
 * of a long session.
 */
export function mergeSubAgentContextStates(
  base: Record<string, ContextState>,
  newer: Record<string, ContextState>,
): Record<string, ContextState> {
  const merged: Record<string, ContextState> = {}
  for (const [id, context] of Object.entries(base)) merged[id] = context
  for (const [id, context] of Object.entries(newer)) {
    delete merged[id]
    merged[id] = context
  }
  const keys = Object.keys(merged)
  if (keys.length <= MAX_SUB_AGENT_CONTEXT_STATES) return merged
  const trimmed: Record<string, ContextState> = {}
  for (const key of keys.slice(keys.length - MAX_SUB_AGENT_CONTEXT_STATES)) {
    trimmed[key] = merged[key]!
  }
  return trimmed
}

/** Build the pane for a REST session snapshot, preserving in-flight streaming. */
export function paneFromSnapshot(
  prior: SessionPane,
  data: SessionSnapshotData,
  bufferedMessageId: string | null,
): SessionPane {
  return {
    ...prior,
    session: data.session,
    messages: mergeSnapshotMessages(data.messages ?? [], prior.messages, bufferedMessageId),
    hiddenCount: data.hiddenCount ?? 0,
    sessionStats: data.sessionStats ?? null,
    contextState: data.contextState ?? null,
    // Server-folded values first, then anything streamed live (live wins so a
    // running sub-agent's newest count is never rolled back by a stale fetch).
    subAgentContextStates: mergeSubAgentContextStates(data.subAgentContextStates ?? {}, prior.subAgentContextStates),
    queuedMessages: data.queueState ?? [],
    pendingPathConfirmations: data.pendingConfirmations ?? [],
    pendingQuestions: data.pendingQuestions ?? [],
    activeWorkflowExecution: data.activeWorkflowExecution ?? null,
    llmRetry: null,
  }
}
