// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { SessionPane } from './SessionPane'

const {
  authFetchMock,
  tasksModalProps,
  settingsModalProps,
  loadSessionMock,
  createSessionMock,
  openPaneMock,
  openTerminalForMock,
  setTerminalOpenMock,
  openSettingsMock,
} = vi.hoisted(() => ({
  authFetchMock: vi.fn(async () => ({ ok: true })),
  tasksModalProps: { isOpen: false, projectId: '' },
  settingsModalProps: { isOpen: false },
  loadSessionMock: vi.fn(async () => undefined),
  createSessionMock: vi.fn(async () => ({ id: 's-new' })),
  openPaneMock: vi.fn(async () => undefined),
  openTerminalForMock: vi.fn(),
  setTerminalOpenMock: vi.fn(),
  openSettingsMock: vi.fn(),
}))

let storeState: Record<string, unknown> = {}

vi.mock('../../stores/session', () => ({
  useSessionStore: Object.assign((selector: (state: unknown) => unknown) => selector(storeState), {
    getState: () => ({
      ...storeState,
      loadSession: loadSessionMock,
      createSession: createSessionMock,
      openPane: openPaneMock,
    }),
  }),
}))

vi.mock('../../stores/terminal', () => ({
  useTerminalStore: (selector: (state: unknown) => unknown) =>
    selector({
      isOpen: false,
      targetProjectId: null,
      openFor: openTerminalForMock,
      setOpen: setTerminalOpenMock,
    }),
}))

let moveRightToLeftSetting = 'false'
vi.mock('../../hooks/useResource', () => ({
  useResource: () => ({ data: resourceState.data, loading: false, error: undefined, refresh: vi.fn() }),
  useResourceWhen: (_enabled: boolean, _resource: unknown, key?: string) => ({
    data: key === 'display.moveRightSidebarToLeft' ? moveRightToLeftSetting : undefined,
    loading: false,
    error: undefined,
    refresh: vi.fn(),
  }),
}))

vi.mock('../plan/SidebarSummaryHeader', () => ({
  CompactContextIndicator: () => <div data-testid="compact-context-indicator" />,
  SidebarSummaryHeader: ({ visible, embedded }: { visible: boolean; embedded?: boolean }) =>
    !visible || !embedded ? null : <div data-testid="pane-summary-header" />,
}))

vi.mock('../settings/GlobalSettingsModal', () => ({
  openSettings: (...args: unknown[]) => openSettingsMock(...args),
}))

const pluginZoneProps: Array<{ id: string; context: Record<string, unknown> }> = []
vi.mock('../plugins/PluginZone', () => ({
  PluginZone: ({ id, context }: { id: string; context: Record<string, unknown> }) => {
    pluginZoneProps.push({ id, context })
    return <div data-plugin-zone={id} />
  },
}))

const pluginMenuProps: Array<Record<string, unknown>> = []
vi.mock('../plugins/PluginMenu', () => ({
  PluginMenu: (props: Record<string, unknown>) => {
    pluginMenuProps.push(props)
    return <button data-testid="plugin-menu" onClick={props.onManage as () => void} />
  },
}))

let resourceState: { data?: { counts: { running: number } } } = {}

vi.mock('../../hooks/useProjects', () => ({
  useProjects: () => ({
    projects: [{ id: 'p1', name: 'acme-app' }],
    refresh: vi.fn(),
    loading: false,
  }),
}))

vi.mock('../../lib/api', () => ({ authFetch: authFetchMock }))

vi.mock('wouter', () => ({
  Link: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a>,
}))

vi.mock('../tasks/TasksModal', () => ({
  TasksModal: (props: { isOpen: boolean; projectId: string }) => {
    tasksModalProps.isOpen = props.isOpen
    tasksModalProps.projectId = props.projectId
    return <div data-testid="tasks-modal" />
  },
}))

vi.mock('../settings/ProjectSettingsModal', () => ({
  ProjectSettingsModal: (props: { isOpen: boolean }) => {
    settingsModalProps.isOpen = props.isOpen
    return <div data-testid="settings-modal" />
  },
}))

const planPanelProps = { sessionId: '', criteriaSidebarOpen: true }
vi.mock('../plan/PlanPanel', () => ({
  PlanPanel: (props: { sessionId: string; criteriaSidebarOpen: boolean }) => {
    planPanelProps.sessionId = props.sessionId
    planPanelProps.criteriaSidebarOpen = props.criteriaSidebarOpen
    return <div data-testid="plan-panel" />
  },
}))

function makePane(id: string, overrides: Record<string, unknown> = {}) {
  return {
    session: { id, projectId: 'p1', metadata: { title: 'Auth refactor' }, isRunning: true, phase: 'build' },
    messages: [],
    hiddenCount: 0,
    currentTodos: [],
    pendingPathConfirmations: [],
    pendingQuestions: [],
    ...overrides,
  }
}

const props = {
  sessionId: 's1',
  focused: false,
  onFocus: vi.fn(),
  onClose: vi.fn(),
}

describe('SessionPane', () => {
  beforeEach(() => {
    moveRightToLeftSetting = 'false'
    storeState = { panes: { s1: makePane('s1') } }
    resourceState = {}
    pluginZoneProps.length = 0
    pluginMenuProps.length = 0
    loadSessionMock.mockClear()
    openTerminalForMock.mockClear()
    setTerminalOpenMock.mockClear()
    createSessionMock.mockClear()
    openPaneMock.mockClear()
    openSettingsMock.mockClear()
    planPanelProps.sessionId = ''
    planPanelProps.criteriaSidebarOpen = false
    tasksModalProps.isOpen = false
    tasksModalProps.projectId = ''
    settingsModalProps.isOpen = false
    authFetchMock.mockClear()
    props.onFocus.mockClear()
    props.onClose.mockClear()
  })

  afterEach(() => cleanup())

  it('renders project tag, title and the full feed panel', () => {
    render(<SessionPane {...props} />)
    expect(screen.getByText('acme-app')).toBeDefined()
    expect(screen.getByText('Auth refactor')).toBeDefined()
    expect(screen.getByTestId('plan-panel')).toBeDefined()
    // Legacy phase labels are not part of the pane header
    expect(screen.queryByText('Build')).toBeNull()
  })

  it('links the session title to the session page', () => {
    render(<SessionPane {...props} />)
    const link = screen.getByRole('link', { name: 'Auth refactor' })
    expect(link.getAttribute('href')).toBe('/p/p1/s/s1')
  })

  it('keeps a plain title span when the pane project is unknown', () => {
    storeState.panes = {
      s1: makePane('s1', { session: { id: 's1', metadata: { title: 'Orphan' } } }),
    }
    render(<SessionPane {...props} />)
    const title = screen.getByText('Orphan')
    expect(title.tagName).toBe('SPAN')
    expect(screen.queryByRole('link', { name: 'Orphan' })).toBeNull()
  })

  it('merges extra classes onto the pane root (flex sizing in columns mode)', () => {
    render(<SessionPane {...props} className="flex-1" />)
    const root = document.querySelector('[data-split-pane="s1"]')
    expect(root?.className).toContain('flex-1')
  })

  it('renders attention badges for pending confirmations and questions', () => {
    storeState.panes = {
      s1: makePane('s1', { pendingPathConfirmations: [{ callId: 'c1' }], pendingQuestions: [{ callId: 'q1' }] }),
    }
    render(<SessionPane {...props} />)
    expect(screen.getByTitle('1 question · 1 confirmation')).toBeDefined()
  })

  it('mounts the pane root as a container so breakpoints apply per pane', () => {
    render(<SessionPane {...props} />)
    const root = document.querySelector('[data-split-pane="s1"]')
    expect(root?.className).toContain('@container')
  })

  it('feeds the scoped session and criteria state into the PlanPanel', () => {
    render(<SessionPane {...props} />)
    expect(planPanelProps.sessionId).toBe('s1')
    // Narrow panes (0px in jsdom) start with the criteria sidebar closed
    expect(planPanelProps.criteriaSidebarOpen).toBe(false)
  })

  it('toggles the per-pane criteria sidebar independently', () => {
    render(<SessionPane {...props} />)
    fireEvent.click(screen.getByLabelText('Show criteria sidebar'))
    expect(planPanelProps.criteriaSidebarOpen).toBe(true)
    fireEvent.click(screen.getByLabelText('Hide criteria sidebar'))
    expect(planPanelProps.criteriaSidebarOpen).toBe(false)
  })

  it('fires close and focus actions', () => {
    render(<SessionPane {...props} />)
    fireEvent.click(screen.getByLabelText('Close pane'))
    expect(props.onClose).toHaveBeenCalledTimes(1)
  })

  it('marks the pane as focused', () => {
    render(<SessionPane {...props} focused={true} />)
    expect(document.querySelector('[data-focused="true"]')).not.toBeNull()
  })

  it('turns the project tag into a dropdown with project actions', () => {
    render(<SessionPane {...props} />)
    fireEvent.click(screen.getByTitle('acme-app'))
    expect(screen.getByText('Manage tasks')).toBeDefined()
    expect(screen.getByText('Open project folder')).toBeDefined()
    expect(screen.getByText('Edit project settings')).toBeDefined()
  })

  it('opens the tasks modal scoped to the pane project from the dropdown', () => {
    render(<SessionPane {...props} />)
    fireEvent.click(screen.getByTitle('acme-app'))
    fireEvent.click(screen.getByText('Manage tasks'))
    expect(tasksModalProps.isOpen).toBe(true)
    expect(tasksModalProps.projectId).toBe('p1')
  })

  it('fires the open-folder endpoint for the pane project from the dropdown', () => {
    render(<SessionPane {...props} />)
    fireEvent.click(screen.getByTitle('acme-app'))
    fireEvent.click(screen.getByText('Open project folder'))
    expect(authFetchMock).toHaveBeenCalledWith('/api/projects/p1/open-folder')
  })

  it('opens the project settings modal for the pane project from the dropdown', () => {
    render(<SessionPane {...props} />)
    fireEvent.click(screen.getByTitle('acme-app'))
    fireEvent.click(screen.getByText('Edit project settings'))
    expect(settingsModalProps.isOpen).toBe(true)
  })

  it('falls back to a plain project-id tag when the project record is unknown', () => {
    storeState.panes = {
      s1: makePane('s1', { session: { id: 's1', projectId: 'ghost-project', metadata: { title: 'Ghost' } } }),
    }
    render(<SessionPane {...props} />)
    expect(screen.getByText('ghost-proj')).toBeDefined()
    expect(screen.queryByTitle('ghost-proj')).toBeNull()
    expect(screen.queryByText('Manage tasks')).toBeNull()
  })

  it('opens the tasks modal scoped to the pane project from the header button', () => {
    render(<SessionPane {...props} />)
    fireEvent.click(screen.getByTestId('pane-tasks'))
    expect(tasksModalProps.isOpen).toBe(true)
    expect(tasksModalProps.projectId).toBe('p1')
  })

  it('shows a running-task badge on the pane tasks button', () => {
    resourceState = { data: { counts: { running: 4 } } }
    render(<SessionPane {...props} />)
    expect(screen.getByTestId('pane-tasks').textContent).toBe('4')
  })

  it('hides the pane tasks and terminal buttons when the pane has no project', () => {
    storeState.panes = {
      s1: makePane('s1', { session: { id: 's1', metadata: { title: 'Orphan' } } }),
    }
    render(<SessionPane {...props} />)
    expect(screen.queryByTestId('pane-tasks')).toBeNull()
    expect(screen.queryByTestId('pane-terminal')).toBeNull()
  })

  it('opens the terminal in the pane project workdir from the pane header', () => {
    storeState.panes = {
      s1: makePane('s1', {
        session: { id: 's1', projectId: 'p1', workdir: '/repo/acme', metadata: { title: 'Test' } },
      }),
    }
    render(<SessionPane {...props} />)
    fireEvent.click(screen.getByTestId('pane-terminal'))
    expect(openTerminalForMock).toHaveBeenCalledWith({ workdir: '/repo/acme', projectId: 'p1' })
  })

  it('refreshes the pane session itself, not the focused session', () => {
    render(<SessionPane {...props} sessionId="s1" />)
    fireEvent.click(screen.getByTestId('pane-refresh'))
    expect(loadSessionMock).toHaveBeenCalledWith('s1', true)
  })

  it('creates and opens a new session in the pane project from the + button', async () => {
    render(<SessionPane {...props} sessionId="s1" />)
    fireEvent.click(screen.getByTestId('pane-new-session'))
    expect(createSessionMock).toHaveBeenCalledWith('p1')
    await Promise.resolve()
    await Promise.resolve()
    expect(openPaneMock).toHaveBeenCalledWith('s-new', { focus: true })
  })

  it('renders the session.header.actions plugin zone with the pane context', () => {
    render(<SessionPane {...props} />)
    const zone = pluginZoneProps.find((z) => z.id === 'session.header.actions')
    expect(zone?.context).toEqual({ projectId: 'p1', projectName: 'acme-app', sessionId: 's1' })
  })

  it('omits the duplicated global plugins menu from the pane header', () => {
    render(<SessionPane {...props} />)
    expect(screen.queryByTestId('plugin-menu')).toBeNull()
  })

  it('hides the embedded summary row while the split control panel is open', () => {
    moveRightToLeftSetting = 'true'
    render(<SessionPane {...props} controlOpen={true} />)
    expect(screen.queryByTestId('pane-summary-header')).toBeNull()
  })

  it('shows the embedded summary row once the control panel is collapsed', () => {
    moveRightToLeftSetting = 'true'
    render(<SessionPane {...props} controlOpen={false} />)
    expect(screen.queryByTestId('pane-summary-header')).not.toBeNull()
  })
})
