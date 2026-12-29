// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { WorkflowInfo } from '../../lib/workflows-actions'

const { launchWorkflowMock, capturedChatInput, storeHolder } = vi.hoisted(() => ({
  launchWorkflowMock: vi.fn(),
  capturedChatInput: {} as {
    onSelectWorkflow?: (workflowId: string, scope?: 'builtin' | 'user' | 'project') => void
  },
  storeHolder: { state: {} as Record<string, unknown> },
}))

const projectWorkflow: WorkflowInfo = {
  id: 'wf-params',
  name: 'Deploy',
  description: '',
  version: '1.0.0',
  scope: 'project',
  parameters: [{ id: 'branch', label: 'Branch', required: true }],
} as WorkflowInfo

const workflowsByWorkdir: Record<string, WorkflowInfo[]> = {}

vi.mock('../../stores/session', () => ({
  useSessionStore: Object.assign((selector: (state: unknown) => unknown) => selector(storeHolder.state), {
    getState: () => ({
      ...storeHolder.state,
      switchMode: vi.fn(),
    }),
  }),
  useIsRunning: () => false,
}))

vi.mock('../../stores/session/session-scope', () => ({
  SessionScopeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useScopedPaneState: (
    scopeId: string | null | undefined,
    pick: (pane: Record<string, unknown>) => unknown,
    flatPick: (state: Record<string, unknown>) => unknown,
    fallback: unknown,
  ) => {
    const state = storeHolder.state as unknown as {
      panes?: Record<string, Record<string, unknown>>
      currentSession?: { id: string }
    }
    if (scopeId && state.panes?.[scopeId]) return pick(state.panes[scopeId]!)
    if (!scopeId || state.currentSession?.id === scopeId) return flatPick(state)
    return fallback
  },
  useSessionScope: () => (storeHolder.state as { focusedSessionId?: string }).focusedSessionId ?? null,
}))

vi.mock('../../lib/resources', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/resources')>()
  return {
    ...actual,
    readAllWorkflows: (workdir?: string) => workflowsByWorkdir[workdir ?? ''] ?? [],
  }
})

vi.mock('../../hooks/useAgents', () => ({ useAgents: () => ({ agents: [], refresh: vi.fn() }) }))
vi.mock('../../hooks/useWorkflows', () => ({
  useWorkflows: (workdir?: string) => ({ workflows: workflowsByWorkdir[workdir ?? ''] ?? [], refresh: vi.fn() }),
}))
vi.mock('../../hooks/useDisplaySettings', () => ({
  useDisplaySettings: () => ({
    showThinking: true,
    showVerboseToolOutput: true,
    showStats: true,
    showAgentDefinitions: true,
    showWorkflowBars: true,
    showSyntaxHighlighting: true,
    maxVisibleItems: 300,
  }),
}))
vi.mock('../../hooks/useAutoScroll', () => ({
  useAutoScroll: () => ({ isAutoScrollActive: true, setAutoScroll: vi.fn(), handleScrollbarGesture: vi.fn() }),
}))
vi.mock('../../hooks/useScrolledSend', () => ({
  useScrolledSend: () => ({ sendMessage: vi.fn(), launchWorkflow: launchWorkflowMock }),
}))
vi.mock('../../hooks/useEffortGateContext', () => ({
  useEffortGateContext: () => ({
    sessionId: 's1',
    currentEffort: undefined,
    warmCache: false,
    gate: { requestEffortSwitch: vi.fn() },
  }),
  useEffortGatedAgentSwitch: () => vi.fn(),
}))
vi.mock('../../hooks/usePromptHistory', () => ({
  usePromptHistory: () => ({
    history: [],
    selectedIndex: -1,
    showHistory: false,
    openHistory: vi.fn(),
    closeHistory: vi.fn(),
    navigateUp: vi.fn(),
    navigateDown: vi.fn(),
    selectCurrent: vi.fn(),
  }),
}))
vi.mock('../../hooks/useKeybindings', () => ({
  useKeybindings: () => ({}),
  useBinding: vi.fn(),
  useAgentSwitchingBindings: vi.fn(),
}))
vi.mock('../../lib/api', () => ({ authFetch: vi.fn() }))
vi.mock('../../lib/focusChatTextarea', () => ({ focusChatTextarea: vi.fn() }))
vi.mock('./useQueuedRebaseTrigger', () => ({ useQueuedRebaseTrigger: () => undefined }))
vi.mock('./MessageList', () => ({ MessageList: () => <div>MessageList</div> }))
vi.mock('./SidebarSummaryHeader', () => ({ SidebarSummaryHeader: () => null }))
vi.mock('../layout/SessionLayout', () => ({
  SessionLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('../shared/ConnectionStatusBar', () => ({ ConnectionStatusBar: () => null }))
vi.mock('../settings/CommandsModal', () => ({ CommandsModal: () => null }))
vi.mock('../settings/WorkflowsModal', () => ({ WorkflowsModal: () => null }))
vi.mock('../settings/ScriptsModal', () => ({ ScriptsModal: () => null }))
vi.mock('../QuickActionModal', () => ({ QuickActionModal: () => null }))
vi.mock('./MessageSearchModal', () => ({
  default: () => null,
  MessageSearchModal: () => null,
}))
vi.mock('./WorkflowParamModal', () => ({
  WorkflowParamModal: ({ workflowName }: { workflowName: string }) => (
    <div data-testid="workflow-param-modal">{workflowName}</div>
  ),
}))
vi.mock('./ChatInput', () => ({
  ChatInput: (props: { onSelectWorkflow?: (workflowId: string, scope?: 'builtin' | 'user' | 'project') => void }) => {
    capturedChatInput.onSelectWorkflow = props.onSelectWorkflow
    return <div data-testid="chat-input" />
  },
}))

import { PlanPanel } from './PlanPanel'

function session(workdir?: string) {
  return {
    id: 's2',
    projectId: 'proj-1',
    workdir,
    mode: 'planner',
    phase: 'build',
    isRunning: false,
    metadata: {},
    metadataEntries: {},
  }
}

function setPanelState(workdir?: string) {
  const base: Record<string, unknown> = {
    panes: {
      s2: {
        session: session(workdir),
        messages: [],
        hiddenCount: 0,
        pendingPathConfirmations: [],
        pendingQuestions: [],
      },
    },
    currentSession: session(workdir),
    focusedSessionId: 's2',
    sessions: [],
    messages: [],
    hiddenCount: 0,
  }
  storeHolder.state = base
}

describe('PlanPanel — workflow launch resolves the active workdir', () => {
  beforeEach(() => {
    launchWorkflowMock.mockClear()
    capturedChatInput.onSelectWorkflow = undefined
    for (const key of Object.keys(workflowsByWorkdir)) delete workflowsByWorkdir[key]
    workflowsByWorkdir['/tmp/proj'] = [projectWorkflow]
    document.body.innerHTML = ''
  })

  it('opens the parameter form after the pane workdir resolves', async () => {
    // Panel sessions load without a workdir first: the project workflow is not
    // visible in the cache for that key yet.
    setPanelState(undefined)
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    await act(async () => {
      root.render(<PlanPanel sessionId="s2" />)
    })

    // The session payload lands with its workdir.
    setPanelState('/tmp/proj')
    await act(async () => {
      root.render(<PlanPanel sessionId="s2" />)
    })

    await act(async () => {
      capturedChatInput.onSelectWorkflow?.('wf-params', 'project')
    })

    expect(container.querySelector('[data-testid="workflow-param-modal"]')).not.toBeNull()
    expect(launchWorkflowMock).not.toHaveBeenCalled()
  })
})
