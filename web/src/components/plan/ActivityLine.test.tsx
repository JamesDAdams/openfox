// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import type { Message, ToolCall } from '@shared/types.js'
import { ActivityLine } from './ActivityLine'

vi.mock('./AssistantMessage', () => ({
  AssistantMessage: ({ message }: { message: Message }) => (
    <div data-testid={`expanded-${message.id}`}>{message.id}</div>
  ),
}))

vi.mock('../shared/Markdown', () => ({
  Markdown: ({ content }: { content: string }) => <div>{content}</div>,
}))

vi.mock('../shared/ToolCallDisplay', () => ({
  ToolCallDisplay: ({ tool }: { tool: string }) => <div data-testid={`tool-${tool}`}>{tool}</div>,
}))

vi.mock('../shared/ThinkingBlockToggle', () => ({
  ThinkingBlockToggle: ({ content }: { content: string }) => <div>thinking:{content}</div>,
}))

afterEach(cleanup)

function makeMessage(id: string, extras: Partial<Message> = {}): Message {
  return {
    id,
    role: 'assistant',
    content: '',
    timestamp: '2026-01-01T00:00:00.000Z',
    ...extras,
  }
}

function makeTool(id: string, name = 'read_file', done = true): ToolCall {
  return {
    id,
    name,
    arguments: { path: `file-${id}.ts` },
    ...(done ? { result: { success: true, output: 'ok', durationMs: 10, truncated: false } } : {}),
  }
}

describe('ActivityLine', () => {
  it('renders a single collapsed line and expands everything on click', () => {
    const messages = [
      makeMessage('a1', { thinkingContent: 'deep thought', toolCalls: [makeTool('t1')] }),
      makeMessage('a2', { toolCalls: [makeTool('t2', 'edit_file')] }),
    ]

    const { container, getByText } = render(<ActivityLine turnId="turn-1" messages={messages} />)

    expect(container.querySelectorAll('[aria-expanded]')).toHaveLength(1)
    expect(container.textContent).toContain('Thought for')
    expect(container.textContent).toContain('2 tool calls')
    expect(container.querySelector('[data-testid="expanded-a1"]')).toBeNull()

    fireEvent.click(container.querySelector('[aria-expanded]')!)
    expect(container.querySelectorAll('[data-testid^="expanded-"]')).toHaveLength(2)

    fireEvent.click(container.querySelector('[aria-expanded]')!)
    expect(container.querySelectorAll('[data-testid^="expanded-"]')).toHaveLength(0)
    void getByText
  })

  it('shows the live thinking state for a streaming turn', () => {
    const messages = [makeMessage('a1', { thinkingContent: 'x', isStreaming: true })]
    const { container } = render(<ActivityLine turnId="turn-thinking" messages={messages} />)
    expect(container.textContent).toContain('Thinking')
  })

  it('shows the running tool while it is pending', () => {
    const messages = [makeMessage('a1', { isStreaming: true, toolCalls: [makeTool('t1', 'run_command', false)] })]
    const { container } = render(<ActivityLine turnId="turn-tool" messages={messages} />)
    expect(container.textContent).toContain('run_command')
  })

  it('keeps text and interactive widgets outside the collapsed line', () => {
    const messages = [
      makeMessage('a1', {
        content: 'final answer',
        thinkingContent: 'thought',
        toolCalls: [makeTool('read', 'read_file'), makeTool('todo', 'todo_write')],
      }),
    ]
    const { container } = render(<ActivityLine turnId="turn-outside" messages={messages} />)
    expect(container.textContent).toContain('final answer')
    expect(container.querySelector('[data-testid="tool-read_file"]')).toBeNull()
  })

  it('preserves the expanded state across re-renders of the streaming turn', () => {
    const messages = [makeMessage('a1', { thinkingContent: 'x', isStreaming: true })]
    const { container, rerender } = render(<ActivityLine turnId="turn-stream" messages={messages} />)

    fireEvent.click(container.querySelector('[aria-expanded]')!)
    expect(container.querySelector('[data-testid="expanded-a1"]')).not.toBeNull()

    rerender(
      <ActivityLine
        turnId="turn-stream"
        messages={[makeMessage('a1', { thinkingContent: 'x more', isStreaming: true })]}
      />,
    )
    expect(container.querySelector('[data-testid="expanded-a1"]')).not.toBeNull()
  })

  it('keeps the final answer below the collapsed activity line', () => {
    const messages = [
      makeMessage('a1', { content: 'I will explore first.', thinkingContent: 'x', toolCalls: [makeTool('t1')] }),
      makeMessage('a2', { content: 'Final answer.' }),
    ]
    const { container } = render(<ActivityLine turnId="turn-order" messages={messages} />)
    const html = container.innerHTML
    const lineIndex = html.indexOf('aria-expanded="false"')
    expect(html.indexOf('Final answer.')).toBeGreaterThan(lineIndex)
    expect(html.indexOf('I will explore first.')).toBeGreaterThan(-1)
  })

  it('renders separate activity lines interleaved between assistant prose messages', () => {
    const messages = [
      makeMessage('a1', { content: 'Preamble before tools.', thinkingContent: 'x', isStreaming: true }),
      makeMessage('a2', { toolCalls: [makeTool('t1')] }),
      makeMessage('a3', { content: 'Middle update.', toolCalls: [makeTool('t2', 'edit_file')] }),
      makeMessage('a4', { content: 'Final answer.' }),
    ]
    const { container } = render(<ActivityLine turnId="turn-interleaved" messages={messages} />)
    const lines = container.querySelectorAll('[aria-expanded="false"]')
    expect(lines.length).toBe(3)
    const html = container.innerHTML
    expect(html.indexOf('Preamble before tools.')).toBeLessThan(html.indexOf('Middle update.'))
    expect(html.indexOf('Middle update.')).toBeLessThan(html.indexOf('Final answer.'))
    // Expanding the first line keeps the other two collapsed
    fireEvent.click(lines[0]!)
    expect(container.querySelectorAll('[aria-expanded="true"]')).toHaveLength(1)
    expect(container.querySelectorAll('[aria-expanded="false"]')).toHaveLength(2)
  })
})
