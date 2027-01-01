import type { SessionSnapshot, StoredEvent } from '../events/types.js'

export interface InterruptedSubAgentInfo {
  subAgentId: string
  subAgentType: string
  prompt: string
  interruptedAt: number
}

export function findInterruptedSubAgentsFromEvents(events: StoredEvent[]): InterruptedSubAgentInfo[] {
  // Locate the latest snapshot (if any). Consolidated/restarted sessions store
  // prior sub-agent messages inside `turn.snapshot` (often externalized into
  // `snapshot_messages` and already hydrated by EventStore.getEvents), with
  // their raw `message.start` / `tool.call` events deleted.
  let snapshotIndex = -1
  let snapshotSeq = -1
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!
    if (event.type === 'turn.snapshot') {
      snapshotIndex = i
      snapshotSeq = event.seq
      break
    }
  }

  let startIdx = 0
  let completedTurnAfterSnapshot = false
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!
    if (event.type === 'chat.done') {
      const data = event.data as { agentType?: string; reason?: string }
      if (data.agentType !== 'sub-agent' && data.reason === 'complete') {
        startIdx = i + 1
        if (snapshotIndex >= 0 && i > snapshotIndex) {
          completedTurnAfterSnapshot = true
        }
        break
      }
    }
  }

  const subAgents = new Map<
    string,
    {
      subAgentId: string
      subAgentType: string
      prompt: string
      interruptedAt: number
    }
  >()

  const messageToSubAgent = new Map<string, string>()
  const completedSubAgents = new Set<string>()

  // Seed state from the latest snapshot when no top-level turn completed after it.
  if (snapshotIndex >= 0 && !completedTurnAfterSnapshot) {
    const snapshot = events[snapshotIndex]!.data as SessionSnapshot
    for (const msg of snapshot.messages ?? []) {
      if (!msg.subAgentId) continue
      messageToSubAgent.set(msg.id, msg.subAgentId)
      if (msg.subAgentType) {
        let entry = subAgents.get(msg.subAgentId)
        if (!entry) {
          entry = {
            subAgentId: msg.subAgentId,
            subAgentType: msg.subAgentType,
            prompt: msg.content ?? '',
            interruptedAt: msg.timestamp,
          }
          subAgents.set(msg.subAgentId, entry)
        } else {
          if (msg.role === 'user' && msg.content && (!entry.prompt || msg.messageKind === 'auto-prompt')) {
            entry.prompt = msg.content
          }
          if (msg.timestamp > entry.interruptedAt) {
            entry.interruptedAt = msg.timestamp
          }
        }
      }
      if (msg.toolCalls?.some((tc) => tc.name === 'return_value')) {
        completedSubAgents.add(msg.subAgentId)
      }
    }
  }

  const rawStartIdx =
    snapshotIndex >= 0 && !completedTurnAfterSnapshot ? Math.max(startIdx, snapshotIndex + 1) : startIdx

  for (let i = rawStartIdx; i < events.length; i++) {
    const event = events[i]!
    if (snapshotSeq >= 0 && !completedTurnAfterSnapshot && event.seq <= snapshotSeq) continue
    if (event.type === 'message.start') {
      const data = event.data as {
        messageId: string
        subAgentId?: string
        subAgentType?: string
        role?: string
        content?: string
        messageKind?: string
      }
      if (data.subAgentId) {
        messageToSubAgent.set(data.messageId, data.subAgentId)
        if (data.subAgentType) {
          let entry = subAgents.get(data.subAgentId)
          if (!entry) {
            entry = {
              subAgentId: data.subAgentId,
              subAgentType: data.subAgentType,
              prompt: data.content ?? '',
              interruptedAt: event.timestamp,
            }
            subAgents.set(data.subAgentId, entry)
          } else {
            if (data.role === 'user' && data.content && (!entry.prompt || data.messageKind === 'auto-prompt')) {
              entry.prompt = data.content
            }
            if (event.timestamp > entry.interruptedAt) {
              entry.interruptedAt = event.timestamp
            }
          }
        }
      }
    }
  }

  for (let i = rawStartIdx; i < events.length; i++) {
    const event = events[i]!
    if (snapshotSeq >= 0 && !completedTurnAfterSnapshot && event.seq <= snapshotSeq) continue
    if (event.type === 'tool.call') {
      const data = event.data as { messageId: string; toolCall: { id: string; name: string } }
      const subAgentId = messageToSubAgent.get(data.messageId)
      if (subAgentId && data.toolCall.name === 'return_value') {
        completedSubAgents.add(subAgentId)
      }
    } else if (event.type === 'chat.done') {
      const data = event.data as { agentType?: string; reason?: string; messageId?: string }
      if (data.agentType === 'sub-agent' && data.reason === 'complete' && data.messageId) {
        const subAgentId = messageToSubAgent.get(data.messageId)
        if (subAgentId) {
          completedSubAgents.add(subAgentId)
        }
      }
    }
  }

  const interrupted: InterruptedSubAgentInfo[] = []
  for (const [id, entry] of subAgents) {
    if (!completedSubAgents.has(id)) {
      interrupted.push({
        subAgentId: entry.subAgentId,
        subAgentType: entry.subAgentType,
        prompt: entry.prompt,
        interruptedAt: entry.interruptedAt,
      })
    }
  }

  return interrupted
}
