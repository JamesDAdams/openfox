// @vitest-environment happy-dom
import type { ReactNode } from 'react'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { SessionLayout } from './SessionLayout'
import { Sidebar } from './Sidebar'
import { SETTINGS_KEYS } from '../../lib/resources'

const { settingsState } = vi.hoisted(() => ({ settingsState: { value: 'false' } }))

vi.mock('../../hooks/useSetting', () => ({
  useSetting: (key: string, fallback = '') => ({
    value: key === SETTINGS_KEYS.DISPLAY_SIDEBAR_EDGE_HOVER ? settingsState.value : fallback,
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
}))

vi.mock('../plugins/PluginBadges', () => ({
  PluginBadges: () => null,
}))

function hover(testId: string) {
  fireEvent.mouseEnter(screen.getByTestId(testId))
  act(() => {
    vi.advanceTimersByTime(200)
  })
}

describe('edge-hover sidebar reveal', () => {
  beforeEach(() => {
    settingsState.value = 'false'
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reveals the collapsed right sidebar on right edge hover and hides on mouse leave', () => {
    settingsState.value = 'true'
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay={false}>
        <div>feed</div>
      </SessionLayout>,
    )

    expect(screen.queryByTestId('criteria-edge-peek')).toBeNull()
    hover('criteria-edge-trigger')
    expect(screen.getByTestId('criteria-edge-peek')).toBeTruthy()
    fireEvent.mouseLeave(screen.getByTestId('criteria-edge-peek'))
    expect(screen.queryByTestId('criteria-edge-peek')).toBeNull()
  })

  it('does nothing on right edge hover when the setting is off', () => {
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay={false}>
        <div>feed</div>
      </SessionLayout>,
    )

    expect(screen.queryByTestId('criteria-edge-trigger')).toBeNull()
    expect(screen.queryByTestId('criteria-edge-peek')).toBeNull()
  })

  it('does not wire the trigger when the right sidebar is in overlay mode', () => {
    settingsState.value = 'true'
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay>
        <div>feed</div>
      </SessionLayout>,
    )

    expect(screen.queryByTestId('criteria-edge-trigger')).toBeNull()
    expect(screen.queryByTestId('criteria-edge-peek')).toBeNull()
  })

  it('does not reveal on a brief edge sweep shorter than the hover delay', () => {
    settingsState.value = 'true'
    render(
      <SessionLayout criteriaSidebarOpen={false} criteriaSidebarOverlay={false}>
        <div>feed</div>
      </SessionLayout>,
    )

    fireEvent.mouseEnter(screen.getByTestId('criteria-edge-trigger'))
    act(() => {
      vi.advanceTimersByTime(50)
    })
    fireEvent.mouseLeave(screen.getByTestId('criteria-edge-trigger'))
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(screen.queryByTestId('criteria-edge-peek')).toBeNull()
  })

  it('reveals the collapsed left sidebar on left edge hover and hides on mouse leave', () => {
    settingsState.value = 'true'
    render(<Sidebar projectId="project-1" isOpen={false} overlay={false} />)

    expect(screen.queryByTestId('sidebar-edge-peek')).toBeNull()
    hover('sidebar-edge-trigger')
    expect(screen.getByTestId('sidebar-edge-peek')).toBeTruthy()
    fireEvent.mouseLeave(screen.getByTestId('sidebar-edge-peek'))
    expect(screen.queryByTestId('sidebar-edge-peek')).toBeNull()
  })

  it('clears the peek when the sidebar is reopened, so re-collapsing does not show it', () => {
    settingsState.value = 'true'
    const { rerender } = render(<Sidebar projectId="project-1" isOpen={false} overlay={false} />)

    hover('sidebar-edge-trigger')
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
