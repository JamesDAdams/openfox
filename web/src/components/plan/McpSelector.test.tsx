/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { McpSelector } from './McpSelector'
import { clearCache } from '../../lib/resourceCache'
import { projectMcpServersResource } from '../../lib/resources'

let mockServers: Array<{
  name: string
  status: string
  tools: { name: string; enabled: boolean; description?: string; estimatedTokens: number }[]
  estimatedTokens: number
  config: { disabled?: boolean }
}> = []

vi.mock('../../lib/api', () => ({
  authFetch: vi.fn(async () => ({ ok: true, json: async () => ({ disabledServers: [] }) })),
}))

vi.mock('../../stores/session', () => ({
  useSessionStore: vi.fn((selector) => {
    const state = { currentSession: { id: 'session-1', workdir: '/tmp/proj' } }
    return selector(state)
  }),
  useIsRunning: vi.fn(() => false),
}))

describe('McpSelector', () => {
  beforeEach(() => {
    mockServers = [
      {
        name: 'alpha',
        status: 'connected',
        tools: [{ name: 'tool-a', enabled: true, estimatedTokens: 100 }],
        estimatedTokens: 100,
        config: {},
      },
      {
        name: 'beta',
        status: 'connected',
        tools: [{ name: 'tool-b', enabled: true, estimatedTokens: 200 }],
        estimatedTokens: 200,
        config: {},
      },
    ]
    clearCache()
    projectMcpServersResource.write(mockServers, '/tmp/proj')
  })
  afterEach(() => {
    cleanup()
  })

  it('shows a hover overlay with the configured server count', () => {
    render(<McpSelector />)
    const trigger = screen.getByRole('button')
    fireEvent.mouseEnter(trigger.parentElement!)
    expect(screen.getByText('2 server(s) configured')).toBeTruthy()
    expect(screen.getByText(/2 MCP server\(s\) available/)).toBeTruthy()
    fireEvent.mouseLeave(trigger.parentElement!)
    expect(screen.queryByText('2 server(s) configured')).toBeNull()
  })

  it('shows the empty overlay when no MCP servers are configured', () => {
    projectMcpServersResource.write([], '/tmp/proj')
    render(<McpSelector />)
    fireEvent.mouseEnter(screen.getByRole('button').parentElement!)
    expect(screen.getByText('No MCP servers configured')).toBeTruthy()
    expect(screen.getByText('0 server(s) configured')).toBeTruthy()
  })

  it('opens the customizations modal on the MCP page when clicked', () => {
    render(<McpSelector />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByTestId('customizations-modal')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-mcp').getAttribute('aria-selected')).toBe('true')
  })

  it('closes the customizations modal with Escape', () => {
    render(<McpSelector />)
    fireEvent.click(screen.getByRole('button'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('customizations-modal')).toBeNull()
  })
})
