import type { Message, MessageSegment, ToolCall, PreparingToolCall } from '@shared/types.js'
import { isCriterionTool } from '../shared/CriteriaGroupDisplay'
import { isMetadataAddPreparing } from '../../lib/session-metadata'

// Display element types for rendering
export type DisplayElement =
  | { type: 'thinking'; content: string }
  | { type: 'text'; content: string }
  | { type: 'preparing_tool_call'; preparing: PreparingToolCall }
  | { type: 'tool_call'; toolCall: ToolCall }
  | { type: 'criteria_group'; toolCalls: ToolCall[]; preparing: PreparingToolCall[] }
  | { type: 'stats'; stats: NonNullable<Message['stats']> }

// Group consecutive criterion tool calls and in-flight metadata adds into a
// single criteria_group element so the box grows live while streaming.
export function groupConsecutiveCriteria(elements: DisplayElement[]): DisplayElement[] {
  const result: DisplayElement[] = []
  let criteriaBuffer: ToolCall[] = []
  let preparingBuffer: PreparingToolCall[] = []

  const flushBuffer = () => {
    if (criteriaBuffer.length > 0 || preparingBuffer.length > 0) {
      result.push({ type: 'criteria_group', toolCalls: criteriaBuffer, preparing: preparingBuffer })
      criteriaBuffer = []
      preparingBuffer = []
    }
  }

  for (const element of elements) {
    if (element.type === 'tool_call' && isCriterionTool(element.toolCall.name)) {
      criteriaBuffer.push(element.toolCall)
    } else if (element.type === 'preparing_tool_call' && isMetadataAddPreparing(element.preparing)) {
      preparingBuffer.push(element.preparing)
    } else {
      flushBuffer()
      result.push(element)
    }
  }

  flushBuffer()
  return result
}

// Convert message to display elements in correct order
export function messageToElements(message: Message, showStats: boolean): DisplayElement[] {
  // If message has segments, use them for accurate ordering
  if (message.segments && message.segments.length > 0) {
    return segmentsToElements(
      message.segments,
      message.toolCalls ?? [],
      message.preparingToolCalls ?? [],
      message.stats,
      showStats,
    )
  }

  // Fallback for messages without segments (legacy or streaming)
  const elements: DisplayElement[] = []

  if (message.thinkingContent) {
    elements.push({ type: 'thinking', content: message.thinkingContent })
  }

  if (message.content) {
    elements.push({ type: 'text', content: message.content })
  }

  if (message.toolCalls) {
    for (const tc of message.toolCalls) {
      elements.push({ type: 'tool_call', toolCall: tc })
    }
  }

  // Add preparing tool calls (temporary, shown while streaming)
  if (message.preparingToolCalls) {
    for (const ptc of message.preparingToolCalls) {
      elements.push({ type: 'preparing_tool_call', preparing: ptc })
    }
  }

  if (showStats && message.stats) {
    elements.push({ type: 'stats', stats: message.stats })
  }

  return elements
}

// Convert stored segments to display elements
function segmentsToElements(
  segments: MessageSegment[],
  toolCalls: ToolCall[],
  preparingToolCalls: PreparingToolCall[],
  stats: Message['stats'],
  showStats: boolean,
): DisplayElement[] {
  const elements: DisplayElement[] = []
  const toolCallMap = new Map(toolCalls.map((tc) => [tc.id, tc]))

  for (const segment of segments) {
    switch (segment.type) {
      case 'text':
        elements.push({ type: 'text', content: segment.content })
        break

      case 'thinking':
        if (segment.content && segment.content.trim().length > 0) {
          elements.push({ type: 'thinking', content: segment.content })
        }
        break

      case 'tool_call': {
        const tc = toolCallMap.get(segment.toolCallId)
        if (tc) {
          elements.push({ type: 'tool_call', toolCall: tc })
        }
        break
      }
    }
  }

  // Add preparing tool calls at the end (during streaming)
  for (const ptc of preparingToolCalls) {
    elements.push({ type: 'preparing_tool_call', preparing: ptc })
  }

  if (showStats && stats) {
    elements.push({ type: 'stats', stats })
  }

  return elements
}
