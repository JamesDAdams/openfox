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
    // Sub-agent runs are process detail of the calling turn: the collapsed
    // line already reports the call_sub_agent call, so their panel is hidden.
    if (item.type === 'subagent') continue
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

export interface ActivitySummary {
  kind: 'thinking' | 'running_tool' | 'done'
  tool?: { name: string; args: Record<string, unknown> }
  preparedTool?: { name: string; arguments?: string }
  thinkingDuration?: number
  toolCallCount: number
  isStreaming: boolean
}

/** Derive what the single-line summary should show from a turn's messages. */
export function summarizeActivity(messages: Message[], pendingConfirmationCallIds: Set<string>): ActivitySummary {
  let toolCallCount = 0
  let kind: ActivitySummary['kind'] = 'done'
  let tool: ActivitySummary['tool']
  let preparedTool: ActivitySummary['preparedTool']
  let thinkingDuration: number | undefined
  const isStreaming = messages.some((m) => m.isStreaming)

  for (const message of messages) {
    const raw = messageToElements(message, false)
    if (message.stats?.thinkingDuration !== undefined) thinkingDuration = message.stats.thinkingDuration

    for (const element of raw) {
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
