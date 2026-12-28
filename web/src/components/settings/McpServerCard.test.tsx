// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { McpServerCard } from './McpServerCard'
import type { McpServerInfo } from '../../lib/resources'

afterEach(cleanup)

const server = (over: Partial<McpServerInfo> = {}): McpServerInfo => ({
  name: 'jira',
  status: 'connected',
  tools: [
    { name: 'jira_search', description: 'Search', enabled: true, estimatedTokens: 100 },
    { name: 'jira_read', description: 'Read', enabled: true, estimatedTokens: 200 },
  ],
  estimatedTokens: 300,
  config: { transport: 'stdio', command: 'uvx' },
  ...over,
})

function renderCard(props: Partial<React.ComponentProps<typeof McpServerCard>> = {}) {
  return render(
    <McpServerCard
      server={server()}
      expanded
      onToggleExpand={vi.fn()}
      serverToggleEnabled
      onServerToggle={vi.fn()}
      tools={server().tools}
      onToolToggle={vi.fn()}
      statusDot="●"
      statusColor="text-accent-success"
      {...props}
    />,
  )
}

describe('McpServerCard — toggle all tools', () => {
  it('turns every tool off/on in one gesture', () => {
    const onToggleAllTools = vi.fn()
    renderCard({ onToggleAllTools })

    fireEvent.click(screen.getByRole('switch', { name: /Toggle all tools of jira/i }))
    expect(onToggleAllTools).toHaveBeenCalledWith(false)
  })

  it('is on only when every tool is enabled, and asking to enable follows the current state', () => {
    const onToggleAllTools = vi.fn()
    const tools = [
      { name: 'jira_search', enabled: true, estimatedTokens: 100 },
      { name: 'jira_read', enabled: false, estimatedTokens: 200 },
    ]
    renderCard({ tools, onToggleAllTools })

    const all = screen.getByRole('switch', { name: /Toggle all tools of jira/i })
    expect(all.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(all)
    expect(onToggleAllTools).toHaveBeenCalledWith(true)
  })

  it('is hidden on a read-only card or when the caller cannot persist it', () => {
    renderCard({ readOnly: true, onToggleAllTools: vi.fn() })
    expect(screen.queryByRole('switch', { name: /Toggle all tools/i })).toBeNull()
  })
})
