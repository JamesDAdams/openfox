/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { clearCache } from '../../lib/resourceCache'
import { projectMcpServersResource } from '../../lib/resources'

let isTouch = true

vi.mock('../../hooks/useIsTouchDevice', () => ({ useIsTouchDevice: () => isTouch }))

vi.mock('../../lib/api', () => ({
  authFetch: vi.fn(async () => ({ ok: true, json: async () => ({ disabledServers: [] }) })),
}))

vi.mock('../../stores/session', () => ({
  useSessionStore: vi.fn((selector: (state: unknown) => unknown) =>
    selector({ currentSession: { id: 'session-1', workdir: '/tmp/proj' } }),
  ),
  useIsRunning: vi.fn(() => false),
}))

import { McpSelector } from './McpSelector'

describe('McpSelector modal', () => {
  beforeEach(() => {
    isTouch = true
    clearCache()
    projectMcpServersResource.write(
      [
        {
          name: 'alpha',
          status: 'connected',
          tools: [{ name: 'tool-a', enabled: true, estimatedTokens: 100 }],
          estimatedTokens: 100,
          config: {},
        },
      ],
      '/tmp/proj',
    )
  })
  afterEach(cleanup)

  it('opens the customizations modal on touch', () => {
    render(<McpSelector />)
    fireEvent.click(screen.getByTestId('customizations-trigger'))
    expect(screen.getByTestId('customizations-modal')).toBeTruthy()
  })

  it('shows the hover panel anchored to the trigger, not a centered dropdown', () => {
    isTouch = false
    render(<McpSelector />)
    fireEvent.mouseEnter(screen.getByTestId('customizations-trigger'))
    expect(screen.getByTestId('customizations-hover')).toBeTruthy()
    expect(screen.queryByTestId('mcp-dropdown')).toBeNull()
  })
})
