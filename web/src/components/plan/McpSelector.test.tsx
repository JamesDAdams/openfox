/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { McpSelector } from './McpSelector'
import { clearCache } from '../../lib/resourceCache'
import { projectMcpServersResource, skillsResource } from '../../lib/resources'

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
    const state = { currentSession: { id: 'session-1', workdir: '/tmp/proj', mode: 'builder' } }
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
    skillsResource.write(
      {
        defaults: [],
        userItems: [],
        projectItems: [],
        items: [],
        projectGroups: [],
        selectedDirectory: null,
        diagnostics: [],
      },
      '/tmp/proj',
    )
  })
  afterEach(() => {
    cleanup()
  })

  it('is an icon-only button: no visible MCP label', () => {
    render(<McpSelector />)
    const trigger = screen.getByTestId('customizations-trigger')
    expect(trigger.textContent).toBe('')
    expect(trigger.getAttribute('aria-label')).toBe('Customizations')
    expect(trigger.querySelector('svg')).not.toBeNull()
  })

  it('shows the VS Code-style hover panel with per-section counts', () => {
    render(<McpSelector />)
    fireEvent.mouseEnter(screen.getByTestId('customizations-trigger'))
    expect(screen.getByTestId('customizations-hover')).toBeTruthy()
    expect(screen.getByText('Session Customizations')).toBeTruthy()
    expect(screen.getByTestId('customizations-hover-row-plugins')).toBeTruthy()
    expect(screen.getByTestId('customizations-hover-row-mcp').textContent).toContain('2')
    expect(screen.getByTestId('customizations-hover-row-skills')).toBeTruthy()
    expect(screen.getByTestId('customizations-hover-row-instructions')).toBeTruthy()
    expect(screen.getByTestId('customizations-hover-row-hooks')).toBeTruthy()
    expect(screen.getByTestId('customizations-hover-browse')).toBeTruthy()
    fireEvent.mouseLeave(screen.getByTestId('customizations-trigger'))
    expect(screen.queryByTestId('customizations-hover')).toBeNull()
  })

  it('opens the customizations modal on the hovered row page', () => {
    render(<McpSelector />)
    fireEvent.mouseEnter(screen.getByTestId('customizations-trigger'))
    fireEvent.click(screen.getByTestId('customizations-hover-row-skills'))
    expect(screen.getByTestId('customizations-modal')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-skills').getAttribute('aria-selected')).toBe('true')
  })

  it('flags a legacy skill with an amber dot on the trigger', () => {
    skillsResource.write(
      {
        defaults: [],
        userItems: [
          {
            id: 'old',
            name: 'old',
            description: '',
            version: '1',
            enabled: true,
            source: 'global-openfox',
            path: '/tmp/old.skill.md',
            legacy: true,
            readOnly: false,
            warnings: [],
          },
        ],
        projectItems: [],
        items: [],
        projectGroups: [],
        selectedDirectory: null,
        diagnostics: [],
      },
      '/tmp/proj',
    )
    render(<McpSelector />)
    expect(screen.getByTestId('customizations-trigger-badge')).toBeTruthy()
  })

  it('opens the customizations modal on the MCP page when clicked', () => {
    render(<McpSelector />)
    fireEvent.click(screen.getByTestId('customizations-trigger'))
    expect(screen.getByTestId('customizations-modal')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-mcp').getAttribute('aria-selected')).toBe('true')
  })

  it('closes the customizations modal with Escape', () => {
    render(<McpSelector />)
    fireEvent.click(screen.getByTestId('customizations-trigger'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('customizations-modal')).toBeNull()
  })
})
