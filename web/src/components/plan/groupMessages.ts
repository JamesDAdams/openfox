import type { Message, ToolCall } from '@shared/types.js'

export type { Message, ToolCall }

// Display item: either a single message, a grouped sub-agent run, a grouped
// script run (command + output of one `.script.md` execution), or a context divider
export type DisplayItem =
  | { type: 'message'; message: Message }
  | { type: 'subagent'; subAgentId: string; subAgentType: string; messages: Message[] }
  | { type: 'script'; scriptRunId: string; scriptName: string; messages: Message[] }
  | { type: 'context-divider'; windowSequence: number }

/**
 * Group messages into display items, collecting sub-agent messages by
 * subAgentId within each context window and emitting complete groups
 * in order of first occurrence.
 *
 * Unlike the previous adjacency-based approach, this correctly handles
 * interleaved messages from parallel sub-agent executions — all messages
 * for one sub-agent within a context window end up in a single group
 * regardless of interleaving.
 *
 * Context window boundaries split sub-agent groups: messages before and
 * after a compaction are in fundamentally different contexts and belong
 * in separate groups.
 *
 * This function preserves object identity for unchanged display items when given
 * a previousItems array, allowing React's memo() to skip unnecessary re-renders.
 */
export function groupMessages(messages: Message[], previousItems: DisplayItem[] = []): DisplayItem[] {
  // Create identity maps from previous items
  const previousItemsByMessageId = new Map<string, DisplayItem>()
  const previousItemsBySubAgentId = new Map<string, DisplayItem>()
  const previousScriptItems = new Map<string, DisplayItem>()

  for (const item of previousItems) {
    if (item.type === 'message') {
      previousItemsByMessageId.set(item.message.id, item)
    } else if (item.type === 'subagent') {
      previousItemsBySubAgentId.set(item.subAgentId, item)
    } else if (item.type === 'script') {
      previousScriptItems.set(item.scriptRunId, item)
    }
  }

  const items: DisplayItem[] = []
  let lastContextWindowId: string | undefined
  let windowSequence = 1

  // Per-window sub-agent buckets: subAgentId → { subAgentType, messages }
  // Reset at each context window boundary so groups don't span compactions.
  let windowBuckets: Map<string, { subAgentType: string; messages: Message[] }> | null = null

  const flushWindowBuckets = () => {
    if (!windowBuckets || windowBuckets.size === 0) return

    // Track first occurrence index of each subAgentId within this window
    // to emit groups in chronological order
    const firstOccurrence = new Map<string, number>()
    let idx = 0
    for (const msg of messages) {
      if (msg.role === 'tool') continue
      if (msg.contextWindowId !== lastContextWindowId) continue
      if (msg.subAgentId && !firstOccurrence.has(msg.subAgentId)) {
        firstOccurrence.set(msg.subAgentId, idx)
      }
      idx++
    }

    // Sort buckets by first occurrence and emit
    const sorted = [...windowBuckets.entries()].sort(
      (a, b) => (firstOccurrence.get(a[0]) ?? 0) - (firstOccurrence.get(b[0]) ?? 0),
    )

    for (const [subAgentId, bucket] of sorted) {
      const previousItem = previousItemsBySubAgentId.get(subAgentId)
      const messagesMatch =
        previousItem?.type === 'subagent' &&
        previousItem.messages.length === bucket.messages.length &&
        previousItem.messages.every((m, j) => m === bucket.messages[j])

      if (messagesMatch) {
        items.push(previousItem)
      } else {
        items.push({
          type: 'subagent',
          subAgentId,
          subAgentType: bucket.subAgentType,
          messages: bucket.messages,
        })
      }
    }

    windowBuckets = null
  }

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i]!
    if (msg.role === 'tool') continue

    // Detect context window boundary
    if (msg.contextWindowId && lastContextWindowId && msg.contextWindowId !== lastContextWindowId) {
      flushWindowBuckets()
      windowSequence++
      items.push({ type: 'context-divider', windowSequence })
    }
    lastContextWindowId = msg.contextWindowId

    if (msg.subAgentId && msg.subAgentType) {
      // Collect into per-window bucket
      if (!windowBuckets) windowBuckets = new Map()
      let bucket = windowBuckets.get(msg.subAgentId)
      if (!bucket) {
        bucket = { subAgentType: msg.subAgentType, messages: [] }
        windowBuckets.set(msg.subAgentId, bucket)
      }
      bucket.messages.push(msg)
    } else if (msg.metadata?.scriptRunId) {
      // Command + output of one script run collapse into a single card, like a
      // sub-agent panel. Consecutive messages share the id, so drain pending
      // sub-agent buckets first (the script card comes after them).
      flushWindowBuckets()
      const scriptRunId = msg.metadata.scriptRunId
      const previousItem = previousScriptItems.get(scriptRunId)
      const last = items[items.length - 1]
      if (last?.type === 'script' && last.scriptRunId === scriptRunId) {
        last.messages.push(msg)
      } else {
        items.push({
          type: 'script',
          scriptRunId,
          scriptName: msg.metadata.name,
          messages: [msg],
        })
      }
      const current = items[items.length - 1]
      if (previousItem?.type === 'script' && current?.type === 'script' && current.scriptRunId === scriptRunId) {
        const same =
          previousItem.messages.length === current.messages.length &&
          previousItem.messages.every((m, j) => m === current.messages[j])
        if (same) items[items.length - 1] = previousItem
      }
    } else {
      // Regular message — flush pending buckets first so groups appear
      // before the next non-sub-agent message
      flushWindowBuckets()

      const previousItem = previousItemsByMessageId.get(msg.id)
      if (previousItem?.type === 'message' && previousItem.message === msg) {
        items.push(previousItem)
      } else {
        items.push({ type: 'message', message: msg })
      }
    }
  }

  // Flush remaining buckets
  flushWindowBuckets()

  return items
}
