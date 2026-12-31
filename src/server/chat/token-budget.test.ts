import { describe, it, expect } from 'vitest'
import {
  estimateToolResultTokens,
  isContextLengthError,
  outputRoom,
  CHARS_PER_TOKEN,
  TOOL_MESSAGE_OVERHEAD_TOKENS,
} from './token-budget.js'

// Basalt/Strata (a fork of Strata): the wording of a rejected oversized request.
const BASALT_OVERFLOW_WITH_ROOM =
  'request exceeds the context window: prompt (250023 tokens) + max tokens (14984) exceeds the context (262144); requests are never truncated. Send a smaller max_tokens (at most 12113 here), or start the server with --fit-max-tokens to shorten it to the room left'
const BASALT_OVERFLOW_NO_ROOM =
  'request exceeds the context window: prompt (360023 tokens) + max tokens (16384) exceeds the context (262144); requests are never truncated. Send a smaller max_tokens (at most 0 here), or start the server with --fit-max-tokens to shorten it to the room left'
const BASALT_LEAVES_NO_ROOM =
  'request exceeds the context window: prompt (360023 tokens) leaves no room to answer in the context (262144); requests are never truncated'

describe('estimateToolResultTokens', () => {
  it('returns 0 for no tool messages', () => {
    expect(estimateToolResultTokens([])).toBe(0)
  })

  it('estimates content tokens plus per-message overhead', () => {
    const content = 'a'.repeat(CHARS_PER_TOKEN * 10)
    expect(estimateToolResultTokens([{ content }])).toBe(TOOL_MESSAGE_OVERHEAD_TOKENS + 10)
  })

  it('rounds partial token buckets up per message', () => {
    expect(estimateToolResultTokens([{ content: 'abc' }])).toBe(TOOL_MESSAGE_OVERHEAD_TOKENS + 1)
    expect(estimateToolResultTokens([{ content: 'abcde' }])).toBe(TOOL_MESSAGE_OVERHEAD_TOKENS + 2)
  })

  it('sums estimates across multiple tool messages', () => {
    const a = 'a'.repeat(CHARS_PER_TOKEN * 5)
    const b = 'b'.repeat(CHARS_PER_TOKEN * 7)
    expect(estimateToolResultTokens([{ content: a }, { content: b }])).toBe(2 * TOOL_MESSAGE_OVERHEAD_TOKENS + 12)
  })
})

describe('isContextLengthError', () => {
  it('detects OpenAI-style maximum context length errors', () => {
    expect(
      isContextLengthError(
        "HTTP 400: This model's maximum context length is 128000 tokens. However, you requested 130000 tokens (120000 in the messages, 10000 in the completion).",
      ),
    ).toBe(true)
  })

  it('detects context window and context_length markers', () => {
    expect(isContextLengthError('context window exceeded')).toBe(true)
    expect(isContextLengthError('context_length is too long')).toBe(true)
  })

  it('detects prompt-too-long framing', () => {
    expect(isContextLengthError('Prompt is too long (12345 tokens > 8192 tokens)')).toBe(true)
  })

  it('detects the llama.cpp context size overflow form', () => {
    expect(isContextLengthError('request (88901 tokens) exceeds the available context size (81920 tokens)')).toBe(true)
    expect(isContextLengthError('exceed_context_size_error')).toBe(true)
  })

  it('detects the Basalt/Strata overflow forms', () => {
    expect(isContextLengthError(BASALT_OVERFLOW_WITH_ROOM)).toBe(true)
    expect(isContextLengthError(BASALT_OVERFLOW_NO_ROOM)).toBe(true)
    expect(isContextLengthError(BASALT_LEAVES_NO_ROOM)).toBe(true)
  })

  it('does not match generic token errors without context framing', () => {
    expect(isContextLengthError('too many tokens')).toBe(false)
    expect(isContextLengthError('maximum output tokens exceeded')).toBe(false)
  })

  it('returns false for unrelated errors and empty input', () => {
    expect(isContextLengthError('Connection refused')).toBe(false)
    expect(isContextLengthError('HTTP 500: internal server error')).toBe(false)
    expect(isContextLengthError(undefined)).toBe(false)
    expect(isContextLengthError('')).toBe(false)
  })
})

describe('outputRoom', () => {
  it('reads the room Basalt/Strata report for an output budget overflow', () => {
    expect(outputRoom(BASALT_OVERFLOW_WITH_ROOM)).toBe(12113)
  })

  it('reports zero when the prompt alone leaves no room', () => {
    expect(outputRoom(BASALT_OVERFLOW_NO_ROOM)).toBe(0)
    expect(outputRoom(BASALT_LEAVES_NO_ROOM)).toBe(0)
  })

  it('is undefined for other backends and unrelated errors', () => {
    expect(outputRoom('request (88901 tokens) exceeds the available context size (81920 tokens)')).toBeUndefined()
    expect(outputRoom("HTTP 400: This model's maximum context length is 128000 tokens")).toBeUndefined()
    expect(outputRoom('Connection refused')).toBeUndefined()
    expect(outputRoom(undefined)).toBeUndefined()
  })
})
