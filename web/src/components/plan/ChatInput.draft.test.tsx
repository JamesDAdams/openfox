// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Attachment } from '@shared/types.js'
import { ChatInput } from './ChatInput'

vi.mock('../../lib/api', () => ({
  authFetch: vi.fn(() => Promise.resolve({ ok: true })),
}))

vi.mock('../../stores/session', () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      currentSession: { id: 's1', workdir: '/tmp', projectId: 'p1', messageCount: 0, pauseState: 'none' },
      panes: {},
      focusedSessionId: null,
      stopGeneration: vi.fn(),
      pauseGeneration: vi.fn(),
      resumeGeneration: vi.fn(),
      cancelQueued: vi.fn(),
      queuedMessages: [],
      restoredInput: null,
      clearRestoredInput: vi.fn(),
    }),
  useIsRunning: () => false,
  useQueuedMessages: () => [],
  usePendingQuestions: () => [],
}))

vi.mock('../../hooks/useScrolledSend', () => ({
  useScrolledSend: () => ({ sendMessage: vi.fn(), launchWorkflow: vi.fn() }),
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

vi.mock('../../components/plan/EffortChangeGate', () => ({
  EffortChangeGateProvider: (props: { children?: unknown }) => <>{props.children}</>,
  useEffortChangeGate: () => ({ requestEffortSwitch: vi.fn() }),
}))

vi.mock('../../hooks/useSetting', () => ({
  useSetting: (_key: string, fallback = '') => ({ value: fallback, loading: false }),
}))

function attachment(id: string): Attachment {
  return { id, filename: `${id}.png`, mimeType: 'image/png', size: 3, data: 'data:image/png;base64,AAAA' }
}

/** Mirrors PlanPanel: attachments live in the parent, ChatInput is controlled. */
const stable = {
  setInput: vi.fn(),
  setDragOver: vi.fn(),
  setErrorMessage: vi.fn(),
  scrollToBottom: vi.fn(),
  openHistory: vi.fn(),
  closeHistory: vi.fn(),
  navigateUp: vi.fn(),
  navigateDown: vi.fn(),
  selectCurrent: vi.fn(),
  setAutoScroll: vi.fn(),
  onOpenMessageSearch: vi.fn(),
  onOpenCommandsModal: vi.fn(),
  onOpenScriptsModal: vi.fn(),
  onOpenWorkflowsModal: vi.fn(),
  onSelectWorkflow: vi.fn(),
  onSelectWorkflowWithSubGroup: vi.fn(),
  onSendCommand: vi.fn(),
  clearInput: vi.fn(),
}

function renderDraftHarness(): void {
  function Harness() {
    const [attachments, setAttachments] = useState<Attachment[]>([])
    return (
      <ChatInput
        input=""
        setInput={stable.setInput}
        attachments={attachments}
        setAttachments={setAttachments as never}
        dragOver={false}
        setDragOver={stable.setDragOver}
        errorMessage={null}
        setErrorMessage={stable.setErrorMessage}
        scrollToBottom={stable.scrollToBottom}
        sessionId="s1"
        showHistory={false}
        history={[]}
        selectedIndex={0}
        openHistory={stable.openHistory}
        closeHistory={stable.closeHistory}
        navigateUp={stable.navigateUp}
        navigateDown={stable.navigateDown}
        selectCurrent={stable.selectCurrent}
        isAutoScrollActive={true}
        setAutoScroll={stable.setAutoScroll}
        onOpenMessageSearch={stable.onOpenMessageSearch}
        onOpenCommandsModal={stable.onOpenCommandsModal}
        onOpenScriptsModal={stable.onOpenScriptsModal}
        onOpenWorkflowsModal={stable.onOpenWorkflowsModal}
        onSelectWorkflow={stable.onSelectWorkflow}
        onSelectWorkflowWithSubGroup={stable.onSelectWorkflowWithSubGroup}
        onSendCommand={stable.onSendCommand}
        clearInput={stable.clearInput}
      />
    )
  }
  render(<Harness />)
}

function renderChatInput(overrides: { setAttachments?: (value: unknown) => void; attachments?: Attachment[] } = {}) {
  return render(
    <ChatInput
      input=""
      setInput={vi.fn()}
      attachments={overrides.attachments ?? []}
      setAttachments={(overrides.setAttachments ?? vi.fn()) as never}
      dragOver={false}
      setDragOver={vi.fn()}
      errorMessage={null}
      setErrorMessage={vi.fn()}
      scrollToBottom={vi.fn()}
      sessionId="s1"
      showHistory={false}
      history={[]}
      selectedIndex={0}
      openHistory={vi.fn()}
      closeHistory={vi.fn()}
      navigateUp={vi.fn()}
      navigateDown={vi.fn()}
      selectCurrent={vi.fn()}
      isAutoScrollActive={true}
      setAutoScroll={vi.fn()}
      onOpenMessageSearch={vi.fn()}
      onOpenCommandsModal={vi.fn()}
      onOpenScriptsModal={vi.fn()}
      onOpenWorkflowsModal={vi.fn()}
      onSelectWorkflow={vi.fn()}
      onSelectWorkflowWithSubGroup={vi.fn()}
      onSendCommand={vi.fn()}
      clearInput={vi.fn()}
    />,
  )
}

describe('ChatInput draft attachments (survive F5)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('restores the attachments saved for this session on mount', () => {
    localStorage.setItem('openfox:draft-attachments:s1', JSON.stringify([attachment('img1'), attachment('img2')]))
    const setAttachments = vi.fn()
    renderChatInput({ setAttachments })
    expect(setAttachments).toHaveBeenCalledWith([attachment('img1'), attachment('img2')])
  })

  it('does not call setAttachments when the draft has no attachments', () => {
    const setAttachments = vi.fn()
    renderChatInput({ setAttachments })
    expect(setAttachments).not.toHaveBeenCalled()
  })

  it('persists the current attachments after a debounce, so a reload keeps them', () => {
    vi.useFakeTimers()
    localStorage.setItem('openfox:draft-attachments:s1', JSON.stringify([attachment('stale')]))
    renderChatInput({ attachments: [attachment('a1')] })
    vi.advanceTimersByTime(600)
    const saved = JSON.parse(localStorage.getItem('openfox:draft-attachments:s1') ?? '[]') as Attachment[]
    expect(saved.map((a) => a.id)).toEqual(['a1'])
  })

  it('restores a saved draft without wiping it on the next save tick', () => {
    vi.useFakeTimers()
    const stored = [attachment('img1')]
    localStorage.setItem('openfox:draft-attachments:s1', JSON.stringify(stored))
    renderDraftHarness()
    vi.advanceTimersByTime(600)
    expect(JSON.parse(localStorage.getItem('openfox:draft-attachments:s1') ?? '[]')).toEqual(stored)
  })
})
