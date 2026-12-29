// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChatInput } from './ChatInput'
import { SETTINGS_KEYS } from '../../lib/resources'

const { setInputMock, setErrorMessageMock, speech, transcriptRef } = vi.hoisted(() => ({
  setInputMock: vi.fn(),
  setErrorMessageMock: vi.fn(),
  speech: {
    state: 'idle' as 'idle' | 'recording' | 'downloading' | 'transcribing',
    supported: true,
    toggle: vi.fn(),
  },
  transcriptRef: { fn: null as ((text: string) => void) | null, partial: null as ((text: string) => void) | null },
}))

vi.mock('../../hooks/useSpeechToText', () => ({
  useSpeechToText: (options: { onTranscript: (text: string) => void; onPartial?: (text: string) => void }) => {
    transcriptRef.fn = options.onTranscript
    transcriptRef.partial = options.onPartial ?? null
    return {
      state: speech.state,
      toggle: speech.toggle,
      start: vi.fn(),
      stop: vi.fn(),
      supported: speech.supported,
    }
  },
}))

const { settingOverrides } = vi.hoisted(() => ({ settingOverrides: {} as Record<string, string> }))

vi.mock('../../hooks/useSetting', () => ({
  useSetting: (key: string, fallback = '') => ({ value: settingOverrides[key] ?? fallback, loading: false }),
}))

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

function chatProps(input = 'bonjour') {
  return {
    input,
    setInput: setInputMock,
    attachments: [] as never[],
    setAttachments: vi.fn(),
    dragOver: false,
    setDragOver: vi.fn(),
    errorMessage: null,
    setErrorMessage: setErrorMessageMock,
    scrollToBottom: vi.fn(),
    sessionId: 's1',
    showHistory: false,
    history: [] as never[],
    selectedIndex: 0,
    openHistory: vi.fn(),
    closeHistory: vi.fn(),
    navigateUp: vi.fn(),
    navigateDown: vi.fn(),
    selectCurrent: vi.fn(),
    isAutoScrollActive: true,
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
}

function renderChat(input = 'bonjour') {
  return render(<ChatInput {...chatProps(input)} />)
}

function renderControlledChat(initial: string) {
  function Harness() {
    const [value, setValue] = useState(initial)
    return <ChatInput {...chatProps(value)} setInput={setValue} />
  }
  return render(<Harness />)
}

function textarea(): HTMLTextAreaElement {
  return screen.getByTestId('chat-input-textarea') as HTMLTextAreaElement
}

afterEach(() => {
  cleanup()
  speech.state = 'idle'
  speech.supported = true
  speech.toggle.mockClear()
  transcriptRef.fn = null
  transcriptRef.partial = null
  for (const key of Object.keys(settingOverrides)) delete settingOverrides[key]
  vi.clearAllMocks()
})

describe('ChatInput microphone button', () => {
  it('renders a mic button left of Send, on desktop and mobile', () => {
    renderChat()
    const mic = screen.getByTestId('chat-mic-button')
    const send = screen.getByTestId('chat-send-button')
    expect(mic).toBeInTheDocument()
    expect(mic.compareDocumentPosition(send)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(mic).toHaveAttribute('aria-label')
    expect(screen.getByTestId('chat-mic-button-touch')).toBeInTheDocument()
  })

  it('toggles speech-to-text on click', () => {
    renderChat()
    fireEvent.click(screen.getByTestId('chat-mic-button'))
    expect(speech.toggle).toHaveBeenCalledTimes(1)
  })

  it('shows a pulsing recording state and a spinner while transcribing, both clickable to cancel', () => {
    speech.state = 'recording'
    const { rerender } = renderChat()
    const mic = screen.getByTestId('chat-mic-button')
    expect(mic.className).toContain('accent-error')
    expect(mic.getAttribute('title')).toContain('Stop')
    expect(mic.querySelector('svg')?.getAttribute('class')).toContain('animate-pulse')

    speech.state = 'transcribing'
    rerender(<ChatInput {...chatProps()} />)
    const busy = screen.getByTestId('chat-mic-button')
    expect(busy).not.toBeDisabled()
    expect(busy.getAttribute('title')).toContain('cancel')
    expect(busy.querySelector('svg')?.getAttribute('class')).toContain('animate-spin')
    fireEvent.click(busy)
    expect(speech.toggle).toHaveBeenCalled()
  })

  it('is hidden when the display setting is off or the browser lacks the APIs', () => {
    settingOverrides[SETTINGS_KEYS.DISPLAY_MIC_BUTTON] = 'false'
    const { unmount } = renderChat()
    expect(screen.queryByTestId('chat-mic-button')).not.toBeInTheDocument()
    unmount()

    delete settingOverrides[SETTINGS_KEYS.DISPLAY_MIC_BUTTON]
    speech.supported = false
    renderChat()
    expect(screen.queryByTestId('chat-mic-button')).not.toBeInTheDocument()
  })

  it('inserts the transcript at the cursor using the latest input, never overwriting typing', () => {
    const { rerender } = renderChat('bonjour')
    rerender(<ChatInput {...chatProps('bonjour et')} />)
    act(() => transcriptRef.fn?.('le monde'))
    expect(setInputMock).toHaveBeenCalledWith('bonjour et le monde')
  })

  it('shows the spoken words live, replacing the previous partial each time', () => {
    renderControlledChat('bonjour')
    act(() => transcriptRef.partial?.('allô'))
    expect(textarea().value).toBe('bonjour allô')
    act(() => transcriptRef.partial?.('allô est-ce'))
    expect(textarea().value).toBe('bonjour allô est-ce')
    act(() => transcriptRef.partial?.('allô est-ce qu’on'))
    expect(textarea().value).toBe('bonjour allô est-ce qu’on')
  })

  it('cancelling removes the live text and restores what was typed', () => {
    renderControlledChat('bonjour')
    act(() => transcriptRef.partial?.('allô est-ce'))
    act(() => transcriptRef.partial?.(''))
    expect(textarea().value).toBe('bonjour')
  })
})
