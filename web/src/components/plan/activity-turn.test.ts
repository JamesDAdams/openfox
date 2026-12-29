// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import type { Message, ToolCall } from '@shared/types.js'
import type { DisplayItem } from './groupMessages'
import { groupActivityTurns, splitActivityParts, splitActivitySegments, summarizeActivity } from './activity-turn'

function message(id: string, role: 'user' | 'assistant', extras: Partial<Message> = {}): Message {
  return {
    id,
    role,
    content: '',
    timestamp: '2026-01-01T00:00:00.000Z',
    ...extras,
  }
}

function toolCall(id: string, name = 'read_file', withResult = true): ToolCall {
  return {
    id,
    name,
    arguments: { path: `file-${id}.ts` },
    ...(withResult ? { result: { success: true, output: 'ok', durationMs: 10, truncated: false } } : {}),
  }
}

function assistantItem(id: string, extras: Partial<Message> = {}, toolCalls?: ToolCall[]): DisplayItem {
  return {
    type: 'message',
    message: message(id, 'assistant', {
      ...(toolCalls ? { toolCalls } : {}),
      ...extras,
    }),
  }
}

describe('groupActivityTurns', () => {
  it('collapses consecutive assistant messages with process content into one activity item', () => {
    const items: DisplayItem[] = [
      { type: 'message', message: message('u1', 'user', { content: 'hi' }) },
      assistantItem('a1', { thinkingContent: 'pondering', content: 'Final answer' }, [toolCall('t1')]),
      assistantItem('a2', { content: 'more' }, [toolCall('t2')]),
      { type: 'message', message: message('u2', 'user', { content: 'next' }) },
    ]

    const result = groupActivityTurns(items, new Set())
    expect(result.map((r) => r.type)).toEqual(['message', 'activity', 'message'])
    const activity = result[1]!
    expect(activity.type === 'activity' && activity.messages.map((m) => m.id)).toEqual(['a1', 'a2'])
  })

  it('splits turns on a user message', () => {
    const items: DisplayItem[] = [
      assistantItem('a1', { thinkingContent: 'x' }),
      { type: 'message', message: message('u1', 'user', { content: 'q' }) },
      assistantItem('a2', { thinkingContent: 'y' }),
    ]
    const result = groupActivityTurns(items, new Set())
    expect(result.map((r) => r.type)).toEqual(['activity', 'message', 'activity'])
  })

  it('splits turns on a context window boundary', () => {
    const items: DisplayItem[] = [
      assistantItem('a1', { thinkingContent: 'x', contextWindowId: 'w1' }),
      assistantItem('a2', { thinkingContent: 'y', contextWindowId: 'w2' }),
    ]
    const result = groupActivityTurns(items, new Set())
    expect(result.map((r) => r.type)).toEqual(['activity', 'activity'])
  })

  it('keeps sub-agent runs visible between the collapsed activity turns', () => {
    const subAgentMsg = message('s1', 'assistant', { subAgentId: 'sa1', subAgentType: 'explorer', content: 'probe' })
    const items: DisplayItem[] = [
      assistantItem('a1', { thinkingContent: 'x' }, [toolCall('t1', 'call_sub_agent')]),
      { type: 'subagent', subAgentId: 'sa1', subAgentType: 'explorer', messages: [subAgentMsg] },
      assistantItem('a2', { content: 'Final answer' }),
    ]
    const result = groupActivityTurns(items, new Set())
    // The sub-agent panel owns the ask_user cards the user has to answer, so it
    // must not be swallowed by the compact activity line.
    expect(result.map((r) => r.type)).toEqual(['activity', 'subagent', 'message'])
    const activity = result[0]!
    expect(activity.type === 'activity' && activity.messages.map((m) => m.id)).toEqual(['a1'])
    expect(result[1]!.type === 'subagent' && result[1]!.subAgentId).toBe('sa1')
  })

  it('keeps a sub-agent ask_user reachable inside the compact feed', () => {
    const askMsg = message('s1', 'assistant', {
      subAgentId: 'sa1',
      subAgentType: 'explorer',
      toolCalls: [{ id: 'call-ask', name: 'ask_user', arguments: { question: 'Which branch?' } }],
    })
    const items: DisplayItem[] = [{ type: 'subagent', subAgentId: 'sa1', subAgentType: 'explorer', messages: [askMsg] }]
    const result = groupActivityTurns(items, new Set())
    expect(result.map((r) => r.type)).toEqual(['subagent'])
  })

  it('leaves text-only assistant messages untouched', () => {
    const items: DisplayItem[] = [assistantItem('a1', { content: 'just text' })]
    const result = groupActivityTurns(items, new Set())
    expect(result).toEqual([{ type: 'message', message: items[0]!.type === 'message' ? items[0]!.message : undefined }])
  })

  it('keeps exempt widgets outside the collapsed process line', () => {
    const messages = [
      message('a1', 'assistant', {
        thinkingContent: 'thought',
        content: 'text',
        toolCalls: [toolCall('ask', 'ask_user'), toolCall('todo', 'todo_write'), toolCall('read', 'read_file')],
      }),
    ]
    const parts = splitActivityParts(messages, true, new Set())
    expect(parts.process).toHaveLength(1)
    expect(parts.process[0]!.elements.every((e) => e.type === 'thinking' || e.type === 'tool_call')).toBe(true)
    const outsideTypes = parts.outside.flatMap((o) => o.elements).map((e) => e.type)
    expect(outsideTypes).toContain('text')
    const outsideToolNames = parts.outside
      .flatMap((o) => o.elements)
      .filter((e) => e.type === 'tool_call')
      .map((e) => (e.type === 'tool_call' ? e.toolCall.name : ''))
    expect(outsideToolNames).toContain('ask_user')
    expect(outsideToolNames).toContain('todo_write')
    expect(outsideToolNames).not.toContain('read_file')
  })

  it('summarizes a running thinking turn', () => {
    const summary = summarizeActivity(
      [message('a1', 'assistant', { thinkingContent: 'x', isStreaming: true })],
      new Set(),
    )
    expect(summary.kind).toBe('thinking')
    expect(summary.isStreaming).toBe(true)
  })

  it('summarizes a running tool call', () => {
    const messages = [
      message('a1', 'assistant', {
        isStreaming: true,
        toolCalls: [toolCall('t1', 'run_command', false)],
      }),
    ]
    const summary = summarizeActivity(messages, new Set())
    expect(summary.kind).toBe('running_tool')
    expect(summary.tool?.name).toBe('run_command')
  })

  it('summarizes a finished turn with tool call count', () => {
    const messages = [
      message('a1', 'assistant', {
        thinkingContent: 'x',
        content: 'done',
        stats: {
          providerId: 'p',
          providerName: 'P',
          backend: 'openai',
          model: 'm',
          mode: 'builder',
          totalTime: 5,
          thinkingDuration: 12,
          toolTime: 1,
          prefillTokens: 1,
          prefillSpeed: 1,
          generationTokens: 1,
          generationSpeed: 1,
        },
        toolCalls: [toolCall('t1'), toolCall('t2')],
      }),
    ]
    const summary = summarizeActivity(messages, new Set())
    expect(summary.kind).toBe('done')
    expect(summary.thinkingDuration).toBe(12)
    expect(summary.toolCallCount).toBe(2)
  })

  it('splits activity segments around assistant prose while keeping tool-only stats merged', () => {
    const stats = {
      providerId: 'p',
      providerName: 'P',
      backend: 'openai' as const,
      model: 'm',
      mode: 'builder',
      totalTime: 1,
      thinkingDuration: 1,
      toolTime: 1,
      prefillTokens: 1,
      prefillSpeed: 1,
      generationTokens: 1,
      generationSpeed: 1,
    }
    const messages = [
      message('a1', 'assistant', { toolCalls: [toolCall('t1')], stats }),
      message('a2', 'assistant', { toolCalls: [toolCall('t2')], content: 'Checkpoint' }),
      message('a3', 'assistant', { toolCalls: [toolCall('t3')] }),
      message('a4', 'assistant', { content: 'Done!' }),
    ]
    const segments = splitActivitySegments(messages, true, new Set())
    expect(segments.map((s) => s.kind)).toEqual(['process', 'outside', 'process', 'outside'])
    expect(segments[0]!.kind === 'process' && segments[0]!.messages.map((m) => m.id)).toEqual(['a1'])
    expect(segments[2]!.kind === 'process' && segments[2]!.messages.map((m) => m.id)).toEqual(['a2', 'a3'])
  })
})
