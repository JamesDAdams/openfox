// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AutoPromptCard } from './AutoPromptCard'
import type { Message } from '@shared/types.js'

const { displaySettingsMock } = vi.hoisted(() => ({
  displaySettingsMock: vi.fn(() => ({ showVerboseToolOutput: false })),
}))

vi.mock('../../hooks/useDisplaySettings', () => ({
  useDisplaySettings: displaySettingsMock,
}))

vi.mock('../shared/ToolCallDisplay', () => ({
  ToolCallDisplay: ({
    tool,
    args,
    result,
    forceCompact,
  }: {
    tool: string
    args: Record<string, unknown>
    result?: string
    forceCompact?: boolean
  }) => (
    <div data-testid="tool-call-display" data-force-compact={String(Boolean(forceCompact))}>
      {tool}:{String(args['skillId'] ?? '')}:{result}
    </div>
  ),
}))

vi.mock('../shared/Markdown', () => ({
  Markdown: ({ content }: { content: string }) => <div>{content}</div>,
}))

afterEach(cleanup)

function message(metadata: Message['metadata']): Message {
  return {
    id: 'm-1',
    role: 'user',
    content: 'Skill ponytail auto-loaded (injected in system prompt).',
    timestamp: new Date().toISOString(),
    isSystemGenerated: true,
    messageKind: 'auto-prompt',
    metadata,
  }
}

describe('AutoPromptCard', () => {
  it('renders an expandable load_skill tool call for skill auto-loads', () => {
    render(
      <AutoPromptCard
        message={message({
          type: 'skill',
          name: 'Ponytail',
          color: '#6b7280',
          skillId: 'ponytail',
          skillPrompt: 'PONYTAIL_BODY',
        })}
      />,
    )

    expect(screen.getByTestId('tool-call-display').textContent).toBe('load_skill:ponytail:PONYTAIL_BODY')
    expect(screen.getByTestId('tool-call-display').getAttribute('data-force-compact')).toBe('true')
    expect(screen.queryByText(/definition injected/)).toBeNull()
  })

  it('honors the expanded tool output setting', () => {
    displaySettingsMock.mockReturnValueOnce({ showVerboseToolOutput: true })
    render(
      <AutoPromptCard
        message={message({
          type: 'skill',
          name: 'Ponytail',
          color: '#6b7280',
          skillId: 'ponytail',
          skillPrompt: 'PONYTAIL_BODY',
        })}
      />,
    )

    expect(screen.getByTestId('tool-call-display').getAttribute('data-force-compact')).toBe('false')
  })

  it('keeps the separator rendering for agent definitions', () => {
    render(
      <AutoPromptCard message={message({ type: 'agent', name: 'Planner', color: '#a855f7', kind: 'definition' })} />,
    )

    expect(screen.getByText('Planner')).toBeTruthy()
    expect(screen.queryByTestId('tool-call-display')).toBeNull()
  })
})
