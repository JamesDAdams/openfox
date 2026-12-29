import type { Message, PreparingToolCall, ToolCall } from '@shared/types.js'
import type { DisplayItem } from './groupMessages.js'
import { isCriterionTool } from '../shared/CriteriaGroupDisplay'
import { groupConsecutiveCriteria, messageToElements, type DisplayElement } from './message-elements.js'
import { deriveToolCallStatus } from '../../lib/toolStatus.js'

export type ActivityFeedItem =
  | { type: 'activity'; id: string; messages: Message[] }
  | { type: 'message'; message: Message }
  | { type: 'subagent'; subAgentId: string; subAgentType: string; messages: Message[] }
  | { type: 'context-divider'; windowSequence: number }

// Widgets that need user interaction stay visible even when the activity line
// is collapsed.
function isExemptToolCall(tc: ToolCall, pendingConfirmationCallIds: Set<string>): boolean {
  if (tc.name === 'ask_user' || tc.name === 'todo_write') return true
  if (isCriterionTool(tc.name)) return true
  if (pendingConfirmationCallIds.has(tc.id)) return true
  return false
}

function isExemptPreparing(ptc: PreparingToolCall): boolean {
  return ptc.name === 'ask_user' || ptc.name === 'todo_write' || isCriterionTool(ptc.name)
}

export interface ActivityParts {
  /** Elements rendered by the collapsed activity line (thinking, tool calls…). */
  process: Array<{ message: Message; elements: DisplayElement[] }>
  /** Outside elements that appear before the last process element of the turn. */
  above: Array<{ message: Message; elements: DisplayElement[] }>
  /** Outside elements that appear after the last process element (the final answer). */
  below: Array<{ message: Message; elements: DisplayElement[] }>
  /** All outside elements in order. */
  outside: Array<{ message: Message; elements: DisplayElement[] }>
}

type FlatElement = { message: Message; element: DisplayElement; isProcess: boolean }

function groupByMessage(flat: FlatElement[]): Array<{ message: Message; elements: DisplayElement[] }> {
  const grouped: Array<{ message: Message; elements: DisplayElement[] }> = []
  for (const entry of flat) {
    const last = grouped[grouped.length - 1]
    if (last && last.message.id === entry.message.id) last.elements.push(entry.element)
    else grouped.push({ message: entry.message, elements: [entry.element] })
  }
  return grouped
}

/** Split a set of assistant messages into process (collapsed) and outside elements. */
export function splitActivityParts(
  messages: Message[],
  showStats: boolean,
  pendingConfirmationCallIds: Set<string>,
): ActivityParts {
  const process: ActivityParts['process'] = []
  const outside: ActivityParts['outside'] = []
  const flat: FlatElement[] = []

  for (const message of messages) {
    const raw = messageToElements(message, showStats)
    const processElements: DisplayElement[] = []
    const outsideElements: DisplayElement[] = []
    const rest: DisplayElement[] = []

    for (const element of raw) {
      if (element.type === 'thinking') processElements.push(element)
      else rest.push(element)
    }

    for (const element of groupConsecutiveCriteria(rest)) {
      switch (element.type) {
        case 'preparing_tool_call':
          if (isExemptPreparing(element.preparing)) outsideElements.push(element)
          else processElements.push(element)
          break
        case 'tool_call':
          if (isExemptToolCall(element.toolCall, pendingConfirmationCallIds)) outsideElements.push(element)
          else processElements.push(element)
          break
        default:
          outsideElements.push(element)
          break
      }
    }

    if (processElements.length > 0) process.push({ message, elements: processElements })
    if (outsideElements.length > 0) outside.push({ message, elements: outsideElements })

    for (const element of raw) {
      const isProcess =
        element.type === 'thinking' ||
        (element.type === 'preparing_tool_call' && !isExemptPreparing(element.preparing)) ||
        (element.type === 'tool_call' && !isExemptToolCall(element.toolCall, pendingConfirmationCallIds))
      flat.push({ message, element, isProcess })
    }
  }

  // The line sits where the turn's process content ends: anything outside
  // before the last process element renders above it, the final answer below.
  let lastProcessIndex = -1
  for (let i = 0; i < flat.length; i++) {
    if (flat[i]!.isProcess) lastProcessIndex = i
  }

  const aboveFlat: FlatElement[] = []
  const belowFlat: FlatElement[] = []
  for (let i = 0; i < flat.length; i++) {
    const entry = flat[i]!
    if (entry.isProcess) continue
    if (i < lastProcessIndex) aboveFlat.push(entry)
    else if (i > lastProcessIndex) belowFlat.push(entry)
  }

  return { process, above: groupByMessage(aboveFlat), below: groupByMessage(belowFlat), outside }
}

export function hasProcessElements(message: Message, pendingConfirmationCallIds: Set<string>): boolean {
  const raw = messageToElements(message, false)
  return raw.some((element) => {
    if (element.type === 'thinking') return true
    if (element.type === 'preparing_tool_call') return !isExemptPreparing(element.preparing)
    if (element.type === 'tool_call') return !isExemptToolCall(element.toolCall, pendingConfirmationCallIds)
    return false
  })
}

/**
 * Collapse consecutive assistant messages that carry process content (thinking
 * or tool calls) into a single `activity` item per turn. Turns end at any
 * non-assistant item or at a context window boundary. Assistant messages with
 * no process content (text only) are left untouched.
 */
export function groupActivityTurns(items: DisplayItem[], pendingConfirmationCallIds: Set<string>): ActivityFeedItem[] {
  const result: ActivityFeedItem[] = []
  let turn: Message[] = []
  let turnWindowId: string | undefined

  const flush = () => {
    if (turn.length === 0) return
    const first = turn[0]!
    if (turn.some((m) => hasProcessElements(m, pendingConfirmationCallIds))) {
      result.push({ type: 'activity', id: first.id, messages: turn })
    } else {
      for (const message of turn) result.push({ type: 'message', message })
    }
    turn = []
    turnWindowId = undefined
  }

  for (const item of items) {
    // Sub-agent runs own interactive widgets (ask_user cards) and are where
    // the user answers them, so their panel stays visible instead of being
    // folded into the collapsed activity line.
    if (item.type === 'subagent') {
      flush()
      result.push(item)
      continue
    }
    if (item.type === 'message' && item.message.role === 'assistant') {
      const windowId = item.message.contextWindowId
      if (turn.length > 0 && windowId !== turnWindowId) flush()
      if (turn.length === 0) turnWindowId = windowId
      turn.push(item.message)
      continue
    }
    flush()
    result.push(item)
  }
  flush()

  return result
}

export type ActivitySegment =
  | {
      kind: 'process'
      id: string
      messages: Message[]
      entries: Array<{ message: Message; elements: DisplayElement[] }>
    }
  | {
      kind: 'outside'
      id: string
      entries: Array<{ message: Message; elements: DisplayElement[] }>
    }

function isProcessElement(element: DisplayElement, pendingConfirmationCallIds: Set<string>): boolean {
  if (element.type === 'thinking') return true
  if (element.type === 'preparing_tool_call') return !isExemptPreparing(element.preparing)
  if (element.type === 'tool_call') return !isExemptToolCall(element.toolCall, pendingConfirmationCallIds)
  return false
}

/**
 * Split assistant messages into alternating `process` (collapsed) and `outside`
 * (always visible prose / interactive widgets) segments in exact chronological
 * order, matching Antigravity-style interleaved activity lines.
 */
export function splitActivitySegments(
  messages: Message[],
  showStats: boolean,
  pendingConfirmationCallIds: Set<string>,
): ActivitySegment[] {
  const segments: ActivitySegment[] = []

  const pushEntry = (kind: 'process' | 'outside', message: Message, element: DisplayElement) => {
    const last = segments[segments.length - 1]
    if (last && last.kind === kind) {
      const lastEntry = last.entries[last.entries.length - 1]
      if (lastEntry && lastEntry.message.id === message.id) lastEntry.elements.push(element)
      else last.entries.push({ message, elements: [element] })
      if (last.kind === 'process' && !last.messages.some((m) => m.id === message.id)) {
        last.messages.push(message)
      }
      return
    }
    const id = `${kind}-${message.id}-${segments.length}`
    if (kind === 'process') {
      segments.push({ kind: 'process', id, messages: [message], entries: [{ message, elements: [element] }] })
    } else {
      segments.push({ kind: 'outside', id, entries: [{ message, elements: [element] }] })
    }
  }

  for (const message of messages) {
    const raw = messageToElements(message, showStats)
    const grouped = groupConsecutiveCriteria(raw)
    const hasVisibleOutside = grouped.some(
      (element) => element.type !== 'stats' && !isProcessElement(element, pendingConfirmationCallIds),
    )

    for (const element of grouped) {
      if (element.type === 'stats') {
        const last = segments[segments.length - 1]
        // Keep stats with consecutive process steps when a message has no prose,
        // so tool-only messages do not split over a stats bar.
        const targetKind: 'process' | 'outside' = !hasVisibleOutside && last?.kind === 'process' ? 'process' : 'outside'
        pushEntry(targetKind, message, element)
        continue
      }
      pushEntry(isProcessElement(element, pendingConfirmationCallIds) ? 'process' : 'outside', message, element)
    }
  }

  return segments
}

export interface ActivitySummary {
  kind: 'thinking' | 'running_tool' | 'done'
  tool?: { name: string; args: Record<string, unknown> }
  preparedTool?: { name: string; arguments?: string }
  thinkingDuration?: number
  toolCallCount: number
  isStreaming: boolean
}

/** Derive the compact summary for a single process segment's entries. */
export function summarizeActivityEntries(
  entries: Array<{ message: Message; elements: DisplayElement[] }>,
  pendingConfirmationCallIds: Set<string>,
): ActivitySummary {
  let toolCallCount = 0
  let kind: ActivitySummary['kind'] = 'done'
  let tool: ActivitySummary['tool']
  let preparedTool: ActivitySummary['preparedTool']
  let thinkingDuration: number | undefined
  const isStreaming = entries.some((entry) => entry.message.isStreaming)

  for (const { message, elements } of entries) {
    if (message.stats?.thinkingDuration !== undefined) thinkingDuration = message.stats.thinkingDuration

    for (const element of elements) {
      if (element.type === 'tool_call') {
        if (!isExemptToolCall(element.toolCall, pendingConfirmationCallIds)) toolCallCount++
        if (deriveToolCallStatus(element.toolCall.result) === 'pending') {
          kind = 'running_tool'
          tool = { name: element.toolCall.name, args: element.toolCall.arguments }
          preparedTool = undefined
        } else {
          kind = 'done'
          tool = undefined
          preparedTool = undefined
        }
      } else if (element.type === 'preparing_tool_call') {
        if (isExemptPreparing(element.preparing)) continue
        kind = 'running_tool'
        preparedTool = { name: element.preparing.name, arguments: element.preparing.arguments }
        tool = undefined
      } else if (element.type === 'thinking') {
        if (isStreaming) kind = 'thinking'
      } else if (element.type === 'text' && element.content.trim().length > 0) {
        kind = 'done'
      }
    }
  }

  return { kind, tool, preparedTool, thinkingDuration, toolCallCount, isStreaming }
}

/** Derive what the single-line summary should show from a turn's messages. */
export function summarizeActivity(messages: Message[], pendingConfirmationCallIds: Set<string>): ActivitySummary {
  return summarizeActivityEntries(
    messages.map((message) => ({ message, elements: messageToElements(message, false) })),
    pendingConfirmationCallIds,
  )
}
