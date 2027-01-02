// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react'
import { SplitControlPanel } from './SplitControlPanel'
import { openNewSessionModal } from '../../lib/new-session-event'

const {
  focusPaneMock,
  closePaneMock,
  reorderPaneMock,
  openPaneMock,
  isPaneOpenMock,
  onLayoutChangeMock,
  createSessionMock,
  resetPendingSessionCreateMock,
} = vi.hoisted(() => ({
  focusPaneMock: vi.fn(),
  closePaneMock: vi.fn(),
  reorderPaneMock: vi.fn(),
  openPaneMock: vi.fn(async () => undefined),
  isPaneOpenMock: vi.fn((_id?: string) => false),
  onLayoutChangeMock: vi.fn(),
  createSessionMock: vi.fn(),
  resetPendingSessionCreateMock: vi.fn(),
}))

let storeState: Record<string, unknown> = {}

vi.mock('../../stores/session', () => ({
  useSessionStore: Object.assign((selector: (state: unknown) => unknown) => selector(storeState), {
    getState: () => storeState,
  }),
}))

vi.mock('../../hooks/useProjects', () => ({
  useProjects: () => ({
    projects: [
      { id: 'p1', name: 'acme-app', workdir: '/home/dev/acme-app' },
      { id: 'p2', name: 'other-repo', workdir: '/home/dev/other-repo' },
    ],
    refresh: vi.fn(),
    loading: false,
  }),
}))

const pane = (id: string, title: string, messages: unknown[] = []) => ({
  session: { id, projectId: 'p1', metadata: { title } },
  messages,
})

const statsMessage = (generationSpeed: number, timestamp = Date.now()) => ({
  id: `m-${generationSpeed}`,
  role: 'assistant',
  content: 'test',
  timestamp: new Date(timestamp).toISOString(),
  tokenCount: 100,
  stats: {
    providerId: 'provider-1',
    providerName: 'Local vLLM',
    backend: 'vllm',
    model: 'test-model',
    mode: 'builder',
    totalTime: 10,
    toolTime: 2,
    prefillTokens: 60_000,
    prefillSpeed: 10_000,
    generationTokens: 60,
    generationSpeed,
  },
})

const makeSummary = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  projectId: 'p1',
  title: `Session ${id}`,
  workdir: `/tmp/${id}`,
  mode: 'builder',
  phase: 'idle',
  isRunning: false,
  isFavorite: false,
  createdAt: '2024-01-01',
  updatedAt: '2024-01-01',
  criteriaCount: 0,
  criteriaCompleted: 0,
  messageCount: 0,
  ...overrides,
})

describe('SplitControlPanel', () => {
  beforeEach(() => {
    storeState = {
      openSessionIds: [],
      focusedSessionId: null,
      panes: {},
      sessions: [],
      focusPane: focusPaneMock,
      closePane: closePaneMock,
      reorderPane: reorderPaneMock,
      openPane: openPaneMock,
      isPaneOpen: isPaneOpenMock,
      createSession: createSessionMock,
      resetPendingSessionCreate: resetPendingSessionCreateMock,
    }
    focusPaneMock.mockClear()
    closePaneMock.mockClear()
    reorderPaneMock.mockClear()
    openPaneMock.mockClear()
    isPaneOpenMock.mockReset()
    isPaneOpenMock.mockImplementation(() => false)
    onLayoutChangeMock.mockClear()
    createSessionMock.mockClear()
    resetPendingSessionCreateMock.mockClear()
  })

  afterEach(() => cleanup())

  function renderPanel() {
    render(<SplitControlPanel layout="columns" onLayoutChange={onLayoutChangeMock} />)
  }

  it('lists open panes with reorder and close controls', () => {
    storeState.openSessionIds = ['s1', 's2']
    storeState.focusedSessionId = 's1'
    storeState.panes = { s1: pane('s1', 'First'), s2: pane('s2', 'Second') }
    renderPanel()

    const first = screen.getByText('First')
    expect(first).toBeDefined()
    expect(screen.getByText('Second')).toBeDefined()

    const rows = document.querySelectorAll('[data-open-pane]')
    expect(rows).toHaveLength(2)

    // Reorder the second pane up
    const secondRow = rows[1] as HTMLElement
    fireEvent.click(secondRow.querySelector('[aria-label="Move pane left"]')!)
    expect(reorderPaneMock).toHaveBeenCalledWith('s2', -1)

    // Close the first pane
    const firstRow = rows[0] as HTMLElement
    fireEvent.click(firstRow.querySelector('[aria-label="Close pane"]')!)
    expect(closePaneMock).toHaveBeenCalledWith('s1')
  })

  it('shows a workspace icon with a hover tooltip on workspace panes only', async () => {
    storeState.openSessionIds = ['s1', 's2']
    storeState.focusedSessionId = 's1'
    storeState.panes = {
      s1: { ...pane('s1', 'First'), session: { ...pane('s1', 'First').session, workspace: '/tmp/ws-feature-a' } },
      s2: pane('s2', 'Second'),
    }
    renderPanel()

    const icon = screen.getByTestId('pane-workspace-icon-s1')
    expect(icon.getAttribute('data-workspace')).toBe('/tmp/ws-feature-a')
    expect(screen.queryByTestId('pane-workspace-icon-s2')).toBeNull()

    fireEvent.mouseEnter(icon.parentElement!)
    const tooltip = await screen.findByRole('tooltip')
    expect(tooltip.textContent).toContain('ws-feature-a')
  })

  it('lists every session in a single others section inside open panes, newest first', () => {
    storeState.openSessionIds = []
    storeState.panes = {}
    storeState.sessions = [
      makeSummary('old-idle', { updatedAt: '2024-01-02', isRunning: false }),
      makeSummary('new-running', { updatedAt: '2024-01-01', isRunning: true }),
      makeSummary('new-idle', { updatedAt: '2024-01-03', isRunning: false }),
    ]
    renderPanel()

    // One list only — no separate Sessions / Active sections remain.
    expect(screen.queryByTestId('sessions-section-active')).toBeNull()
    const other = screen.getByTestId('sessions-section-other')
    expect(other.getAttribute('data-collapsed')).toBe('true')
    expect(other.querySelectorAll('[data-session-item]').length).toBe(0)

    fireEvent.click(screen.getByLabelText('Toggle other sessions'))
    expect(other.getAttribute('data-collapsed')).toBe('false')
    const items = [...other.querySelectorAll('[data-session-item]')].map((el) => el.getAttribute('data-session-item'))
    expect(items).toEqual(['new-idle', 'old-idle', 'new-running'])
  })

  it('puts the new-session plus button on the open panes header', () => {
    storeState.openSessionIds = []
    storeState.panes = {}
    renderPanel()

    const header = screen.getByText('Open panes')
    expect(header.parentElement?.querySelector('[aria-label="New session"]')).not.toBeNull()
  })

  it('stacks the project name under the session title', () => {
    storeState.sessions = [makeSummary('s1', { title: 'Fix the build' })]
    renderPanel()
    fireEvent.click(screen.getByLabelText('Toggle other sessions'))

    const item = document.querySelector('[data-session-item="s1"]') as HTMLElement
    const title = item.querySelector('.truncate') as HTMLElement
    const stack = title.parentElement as HTMLElement
    expect(stack.className).toContain('flex-col')
    expect(stack.textContent).toContain('Fix the build')
    expect(stack.textContent).toContain('acme-app')
  })

  it('opens a closed session as a pane and focuses an open one', () => {
    storeState.openSessionIds = ['s1']
    storeState.focusedSessionId = 's1'
    storeState.panes = { s1: pane('s1', 'First') }
    storeState.sessions = [makeSummary('s1'), makeSummary('s2')]
    isPaneOpenMock.mockImplementation((id?: string) => id === 's1')

    renderPanel()

    fireEvent.click(screen.getByLabelText('Toggle other sessions'))
    const items = document.querySelectorAll('[data-session-item]')
    // s2 is closed → openPane
    fireEvent.click(items[1] as HTMLElement)
    expect(openPaneMock).toHaveBeenCalledWith('s2', { focus: true })

    // s1 is already open → focus
    fireEvent.click(items[0] as HTMLElement)
    expect(focusPaneMock).toHaveBeenCalledWith('s1')
  })

  it('switches the pane layout via the segmented control', () => {
    storeState.openSessionIds = ['s1']
    storeState.panes = { s1: pane('s1', 'One') }
    renderPanel()
    fireEvent.click(screen.getByLabelText('Single layout'))
    expect(onLayoutChangeMock).toHaveBeenCalledWith('single')
    fireEvent.click(screen.getByLabelText('Grid layout'))
    expect(onLayoutChangeMock).toHaveBeenCalledWith('grid')
    fireEvent.click(screen.getByLabelText('Columns layout'))
    expect(onLayoutChangeMock).toHaveBeenCalledWith('columns')
  })

  it('marks the active layout button as pressed', () => {
    storeState.openSessionIds = ['s1']
    storeState.panes = { s1: pane('s1', 'One') }
    const { rerender } = render(<SplitControlPanel layout="single" onLayoutChange={onLayoutChangeMock} />)
    expect(screen.getByLabelText('Single layout').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByLabelText('Columns layout').getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByLabelText('Grid layout').getAttribute('aria-pressed')).toBe('false')
    rerender(<SplitControlPanel layout="grid" onLayoutChange={onLayoutChangeMock} />)
    expect(screen.getByLabelText('Grid layout').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByLabelText('Single layout').getAttribute('aria-pressed')).toBe('false')
  })

  it('collapses to zero width when hidden', () => {
    storeState.openSessionIds = ['s1']
    storeState.panes = { s1: pane('s1', 'One') }
    render(<SplitControlPanel layout="columns" onLayoutChange={onLayoutChangeMock} collapsed />)
    const aside = document.querySelector('aside')
    expect(aside?.className).toContain('w-0')
    expect(aside?.className).toContain('overflow-hidden')
  })

  it('does not render the removed generation stats section', () => {
    storeState.openSessionIds = ['s1']
    storeState.focusedSessionId = 's1'
    storeState.panes = { s1: pane('s1', 'First', [statsMessage(30, Date.now() - 60_000)]) }
    renderPanel()
    expect(screen.queryByTestId('aggregate-stats')).toBeNull()
  })

  it('opens the project picker from the plus button', () => {
    renderPanel()
    fireEvent.click(screen.getByLabelText('New session'))
    expect(screen.getByText('acme-app')).toBeDefined()
    expect(screen.getByText('other-repo')).toBeDefined()
  })

  it('opens the project picker on the open-new-session-modal event', () => {
    renderPanel()
    expect(screen.queryByText('acme-app')).toBeNull()
    act(() => {
      openNewSessionModal()
    })
    expect(screen.getByText('acme-app')).toBeDefined()
  })

  it('creates a session in the chosen project and opens it as a focused pane', async () => {
    createSessionMock.mockResolvedValue({ id: 's9', projectId: 'p2' })
    renderPanel()
    fireEvent.click(screen.getByLabelText('New session'))
    fireEvent.click(screen.getByText('other-repo'))

    await waitFor(() => expect(createSessionMock).toHaveBeenCalledWith('p2'))
    await waitFor(() => expect(openPaneMock).toHaveBeenCalledWith('s9', { focus: true }))
    expect(resetPendingSessionCreateMock).toHaveBeenCalled()
  })

  it('keeps the picker open with an inline error when session creation fails', async () => {
    createSessionMock.mockResolvedValue(null)
    renderPanel()
    fireEvent.click(screen.getByLabelText('New session'))
    fireEvent.click(screen.getByText('other-repo'))

    await waitFor(() => expect(createSessionMock).toHaveBeenCalledWith('p2'))
    expect(openPaneMock).not.toHaveBeenCalled()
    expect(resetPendingSessionCreateMock).not.toHaveBeenCalled()
    // The picker stays open and surfaces the failure instead of silently closing
    expect(screen.getByText(/could not create/i)).toBeDefined()
    expect(screen.getByText('other-repo')).toBeDefined()
  })

  it('lists open-pane sessions alongside the rest in the others list', () => {
    storeState.openSessionIds = ['s1']
    storeState.focusedSessionId = 's1'
    storeState.panes = { s1: pane('s1', 'Pinned running') }
    storeState.sessions = [
      { ...makeSummary('s1'), title: 'Pinned running', isRunning: true },
      { ...makeSummary('s2'), title: 'Other running', isRunning: true },
    ]

    renderPanel()
    fireEvent.click(screen.getByLabelText('Toggle other sessions'))
    const other = screen.getByTestId('sessions-section-other')
    const ids = [...other.querySelectorAll('[data-session-item]')].map((el) => el.getAttribute('data-session-item'))
    expect(ids).toEqual(['s1', 's2'])
  })

  it('shows the animated dot loader on running conversations in open panes and others', () => {
    storeState.openSessionIds = ['s1', 's2']
    storeState.focusedSessionId = 's1'
    storeState.panes = {
      s1: {
        session: { id: 's1', projectId: 'p1', isRunning: true, metadata: { title: 'Working pane' } },
        messages: [],
      },
      s2: { session: { id: 's2', projectId: 'p1', isRunning: false, metadata: { title: 'Idle pane' } }, messages: [] },
    }
    storeState.sessions = [
      { ...makeSummary('s1'), title: 'Working pane', isRunning: true },
      { ...makeSummary('s2'), title: 'Idle pane', isRunning: false },
      { ...makeSummary('s3'), title: 'Working other', isRunning: true },
    ]

    renderPanel()
    fireEvent.click(screen.getByLabelText('Toggle other sessions'))

    expect(document.querySelector('[data-open-pane="s1"] [data-testid="running-dots-loader"]')).not.toBeNull()
    expect(document.querySelector('[data-open-pane="s2"] [data-testid="running-dots-loader"]')).toBeNull()
    expect(document.querySelector('[data-session-item="s3"] [data-testid="running-dots-loader"]')).not.toBeNull()
    expect(document.querySelector('[data-session-item="s2"] [data-testid="running-dots-loader"]')).toBeNull()
  })
})
