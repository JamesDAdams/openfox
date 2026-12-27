// @vitest-environment happy-dom
import type { ReactNode } from 'react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SessionLayout } from './SessionLayout'
import { Sidebar } from './Sidebar'
import { SETTINGS_KEYS } from '../../lib/resources'

const { settingsState } = vi.hoisted(() => ({
  settingsState: {} as Record<string, string>,
}))

vi.mock('../../hooks/useSetting', () => ({
  useSetting: (key: string, fallback = '') => ({
    value: settingsState[key] ?? fallback,
    loading: false,
  }),
}))

vi.mock('../../stores/session/session-scope', () => ({
  useScopedPaneState: () => null,
}))

vi.mock('../plan/SessionSidebar', () => ({
  SessionSidebar: () => <div data-testid="session-sidebar" />,
}))

vi.mock('../../stores/session', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      sessions: [],
      currentSession: null,
      unreadSessionIds: [],
      deleteSession: vi.fn(),
      deleteAllSessions: vi.fn(),
      loadMoreSessions: vi.fn(),
      sessionsHasMore: false,
      sessionsPaginationLoading: false,
      sessionsWithPendingConfirmations: [],
      pendingPathConfirmations: [],
      toggleFavorite: vi.fn(),
      connectionStatus: 'connected',
    }),
}))

vi.mock('wouter', () => ({
  useLocation: () => ['/', vi.fn()],
  Link: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}))

vi.mock('../../hooks/useCurrentProject', () => ({
  useCurrentProject: () => ({ id: 'project-1', name: 'Project', workdir: '/tmp/project' }),
}))

vi.mock('../../hooks/useKeybindings', () => ({
  useKeybindings: () => ({}),
  useBinding: () => {},
}))

vi.mock('../settings/ProjectSettingsModal', () => ({
  ProjectSettingsModal: () => null,
}))

vi.mock('../plugins/PluginZone', () => ({
  PluginZone: ({ children }: { children: ReactNode }) => <>{children}</>,
  usePrewarmZoneContent: () => {},
}))

vi.mock('../plugins/PluginBadges', () => ({
  PluginBadges: () => null,
}))

describe('edge-hover sidebar reveal', () => {
  beforeEach(() => {
    for (const key of Object.keys(settingsState)) delete settingsState[key]
  })

  it('reveals the collapsed right sidebar on right edge hover and hides on mouse leave', () => {
    settingsState[SETTINGS_KEYS.DISPLAY_MOVE_RIGHT_SIDEBAR_TO_LEFT] = 'false'
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_RIGHT_EDGE_HOVER] = 'true'
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay={false}>
        <div>feed</div>
      </SessionLayout>,
    )

    expect(screen.queryByTestId('criteria-edge-peek')).toBeNull()
    fireEvent.mouseMove(screen.getByTestId('criteria-edge-trigger'))
    expect(screen.getByTestId('criteria-edge-peek')).toBeTruthy()
    fireEvent.mouseLeave(screen.getByTestId('criteria-edge-peek'))
    expect(screen.queryByTestId('criteria-edge-peek')).toBeNull()
  })

  it('does nothing on right edge hover when the setting is off', () => {
    settingsState[SETTINGS_KEYS.DISPLAY_MOVE_RIGHT_SIDEBAR_TO_LEFT] = 'false'
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay={false}>
        <div>feed</div>
      </SessionLayout>,
    )
    expect(screen.queryByTestId('criteria-edge-trigger')).toBeNull()
    expect(screen.queryByTestId('criteria-edge-peek')).toBeNull()
  })

  it('does not wire the right edge peek when the right sidebar is docked on the left', () => {
    settingsState[SETTINGS_KEYS.DISPLAY_MOVE_RIGHT_SIDEBAR_TO_LEFT] = 'true'
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_RIGHT_EDGE_HOVER] = 'true'
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay={false}>
        <div>feed</div>
      </SessionLayout>,
    )
    expect(screen.queryByTestId('criteria-edge-trigger')).toBeNull()
  })

  it('keeps the two sides independent: left enabled does not enable the right side', () => {
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_LEFT_EDGE_HOVER] = 'true'
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay={false}>
        <div>feed</div>
      </SessionLayout>,
    )

    expect(screen.queryByTestId('criteria-edge-trigger')).toBeNull()
  })

  it('sizes the trigger zone from the configured percentage of the screen width', () => {
    settingsState[SETTINGS_KEYS.DISPLAY_MOVE_RIGHT_SIDEBAR_TO_LEFT] = 'false'
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_RIGHT_EDGE_HOVER] = 'true'
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_RIGHT_EDGE_HOVER_PERCENT] = '5'
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay={false}>
        <div>feed</div>
      </SessionLayout>,
    )

    expect(screen.getByTestId('criteria-edge-trigger').style.width).toBe('5vw')
  })

  it('clamps an out-of-range percentage', () => {
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_LEFT_EDGE_HOVER] = 'true'
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_LEFT_EDGE_HOVER_PERCENT] = '900'
    render(<Sidebar projectId="project-1" isOpen={false} overlay={false} />)

    expect(screen.getByTestId('sidebar-edge-trigger').style.width).toBe('20vw')
  })

  it('does not wire the trigger when the right sidebar is in overlay mode', () => {
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_RIGHT_EDGE_HOVER] = 'true'
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay>
        <div>feed</div>
      </SessionLayout>,
    )

    expect(screen.queryByTestId('criteria-edge-trigger')).toBeNull()
    expect(screen.queryByTestId('criteria-edge-peek')).toBeNull()
  })

  it('reveals the collapsed left sidebar on left edge hover and hides on mouse leave', () => {
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_LEFT_EDGE_HOVER] = 'true'
    render(<Sidebar projectId="project-1" isOpen={false} overlay={false} />)

    expect(screen.queryByTestId('sidebar-edge-peek')).toBeNull()
    fireEvent.mouseMove(screen.getByTestId('sidebar-edge-trigger'))
    expect(screen.getByTestId('sidebar-edge-peek')).toBeTruthy()
    fireEvent.mouseLeave(screen.getByTestId('sidebar-edge-peek'))
    expect(screen.queryByTestId('sidebar-edge-peek')).toBeNull()
  })

  it('clears the peek when the sidebar is reopened, so re-collapsing does not show it', () => {
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_LEFT_EDGE_HOVER] = 'true'
    const { rerender } = render(<Sidebar projectId="project-1" isOpen={false} overlay={false} />)

    fireEvent.mouseMove(screen.getByTestId('sidebar-edge-trigger'))
    expect(screen.getByTestId('sidebar-edge-peek')).toBeTruthy()

    rerender(<Sidebar projectId="project-1" isOpen overlay={false} />)
    rerender(<Sidebar projectId="project-1" isOpen={false} overlay={false} />)
    expect(screen.queryByTestId('sidebar-edge-peek')).toBeNull()
    expect(screen.getByTestId('sidebar-edge-trigger')).toBeTruthy()
  })

  it('does nothing on left edge hover when the setting is off', () => {
    render(<Sidebar projectId="project-1" isOpen={false} overlay={false} />)

    expect(screen.queryByTestId('sidebar-edge-trigger')).toBeNull()
    expect(screen.queryByTestId('sidebar-edge-peek')).toBeNull()
  })
})

describe('edge-hover trigger excluded over the chat composer', () => {
  beforeEach(() => {
    for (const key of Object.keys(settingsState)) delete settingsState[key]
    settingsState[SETTINGS_KEYS.DISPLAY_SIDEBAR_LEFT_EDGE_HOVER] = 'true'
  })

  it('does not reveal when the pointer enters the strip at or below the composer top', () => {
    // happy-dom returns 0 for getBoundingClientRect; stub the composer box
    const composer = document.createElement('div')
    composer.setAttribute('data-plugin-zone', 'composer')
    composer.getBoundingClientRect = () =>
      ({ top: 700, bottom: 900, height: 200, left: 0, right: 800, width: 800, x: 0, y: 700, toJSON() {} }) as DOMRect
    document.body.appendChild(composer)

    render(<Sidebar projectId="project-1" isOpen={false} overlay={false} />)
    fireEvent.mouseMove(screen.getByTestId('sidebar-edge-trigger'), { clientY: 750 })
    expect(screen.queryByTestId('sidebar-edge-peek')).toBeNull()

    fireEvent.mouseMove(screen.getByTestId('sidebar-edge-trigger'), { clientY: 300 })
    expect(screen.getByTestId('sidebar-edge-peek')).toBeTruthy()

    composer.remove()
  })
})
