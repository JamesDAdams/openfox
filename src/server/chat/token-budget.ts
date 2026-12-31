import type { RequestContextMessage } from './request-context.js'

/** Rough token estimate: ~4 chars per token, matching the tool-definition estimate in mcp/manager.ts. */
export const CHARS_PER_TOKEN = 4

/** JSON framing overhead per tool message (role, tool_call_id, content key). */
export const TOOL_MESSAGE_OVERHEAD_TOKENS = 16

export function estimateToolResultTokens(toolMessages: Array<Pick<RequestContextMessage, 'content'>>): number {
  return toolMessages.reduce(
    (sum, message) => sum + TOOL_MESSAGE_OVERHEAD_TOKENS + Math.ceil(message.content.length / CHARS_PER_TOKEN),
    0,
  )
}

const CONTEXT_LENGTH_ERROR_PATTERN =
  /context\s*length|context_length|context window|context size|exceed_context_size|prompt (?:is )?too long/i

export function isContextLengthError(message: string | undefined): boolean {
  if (!message) return false
  return CONTEXT_LENGTH_ERROR_PATTERN.test(message)
}

// Basalt/Strata report the room left for the answer when a request overflows:
// "request exceeds the context window: prompt (N tokens) + max tokens (M)
//  exceeds the context (C); requests are never truncated. Send a smaller
//  max_tokens (at most R here), ...". The "leaves no room to answer" form
// (sent when max_tokens is 0) means the prompt alone does not fit: room 0.
const AT_MOST_ROOM_PATTERN = /\(at most (\d+) here\)/i
const NO_ROOM_PATTERN = /leaves no room to answer in the context \(\d+/i

/**
 * Room the backend reported for the answer (maxTokens) after rejecting a
 * request for exceeding its context window, from Basalt/Strata's wording.
 * 0 means the prompt alone does not fit, so a smaller maxTokens cannot help.
 * Undefined when the error carries no such hint (other backends).
 */
export function outputRoom(message: string | undefined): number | undefined {
  if (!message) return undefined
  const match = AT_MOST_ROOM_PATTERN.exec(message)
  if (match) return Number(match[1])
  if (NO_ROOM_PATTERN.test(message)) return 0
  return undefined
}
