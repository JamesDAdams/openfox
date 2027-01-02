// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 0))
vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))

const lsStore = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: vi.fn((key: string) => lsStore.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => {
    lsStore.set(key, value)
  }),
  removeItem: vi.fn((key: string) => {
    lsStore.delete(key)
  }),
})

const { wsSendMock, wsSubscribeMock, wsConnectMock, wsDisconnectMock, wsStatusMock } = vi.hoisted(() => ({
  wsSendMock: vi.fn(() => 'message-id'),
  wsSubscribeMock: vi.fn(() => () => undefined),
  wsConnectMock: vi.fn(async () => undefined),
  wsDisconnectMock: vi.fn(() => undefined),
  wsStatusMock: vi.fn(() => undefined),
}))

vi.mock('../../lib/ws', () => ({
  wsClient: {
    send: wsSendMock,
    subscribe: wsSubscribeMock,
    connect: wsConnectMock,
    disconnect: wsDisconnectMock,
    onStatusChange: wsStatusMock,
  },
}))

vi.mock('../../lib/sound', () => ({
  playNotification: vi.fn(),
  playAchievement: vi.fn(),
  playIntervention: vi.fn(),
  playWaitingForUser: vi.fn(),
  playNewMessage: vi.fn(),
}))

function makeSession(id: string) {
  return {
    id,
    projectId: 'project-1',
    workdir: `/tmp/${id}`,
    mode: 'planner',
    phase: 'plan',
    isRunning: false,
    criteria: [],
    summary: null,
  }
}

function makeMessages(sessionId: string) {
  return [
    {
      id: `${sessionId}-user`,
      role: 'user',
      content: 'merge the MR',
      timestamp: '2026-01-01T00:00:00.000Z',
      tokenCount: 0,
      isStreaming: false,
    },
    {
      id: `${sessionId}-assistant`,
      role: 'assistant',
      content: 'MR merged',
      timestamp: '2026-01-01T00:00:01.000Z',
      tokenCount: 0,
      isStreaming: false,
    },
  ]
}

let fetchResponses: Record<string, unknown> = {}

const fetchMock = vi.fn((url: string) => {
  const key = Object.keys(fetchResponses).find((candidate) => String(url).includes(candidate))
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(key ? fetchResponses[key] : { success: true }),
  })
})

vi.stubGlobal('fetch', fetchMock)

async function loadSessionStore() {
  vi.resetModules()
  const module = await import('../session')
  return module.useSessionStore
}

describe('refocusing an already-loaded session resyncs the server router', () => {
  beforeEach(() => {
    wsSendMock.mockClear()
    fetchMock.mockClear()
    fetchResponses = {}
  })

  it('sends session.load and refetches missed messages when focusing back a loaded session', async () => {
    const useSessionStore = await loadSessionStore()

    // Initial load of session-1, then switch to session-2, then back to session-1.
    await useSessionStore.getState().loadSession('session-1')
    await useSessionStore.getState().loadSession('session-2')

    wsSendMock.mockClear()
    fetchMock.mockClear()
    // While session-2 was focused, session-1 completed a turn server-side.
    fetchResponses['/api/sessions/session-1'] = {
      session: makeSession('session-1'),
      messages: makeMessages('session-1'),
    }

    await useSessionStore.getState().loadSession('session-1')

    expect(wsSendMock).toHaveBeenCalledWith('session.load', { sessionId: 'session-1' })
    const paneMessages = useSessionStore.getState().panes['session-1']!.messages
    expect(paneMessages.map((m) => m.id)).toEqual(['session-1-user', 'session-1-assistant'])
    expect(paneMessages[1]!.content).toBe('MR merged')
  })

  it('keeps other panes intact when resyncing a focus swap', async () => {
    const useSessionStore = await loadSessionStore()
    await useSessionStore.getState().loadSession('session-1')
    await useSessionStore.getState().loadSession('session-2')
    fetchResponses['/api/sessions/session-1'] = {
      session: makeSession('session-1'),
      messages: makeMessages('session-1'),
    }

    await useSessionStore.getState().loadSession('session-1')

    const state = useSessionStore.getState()
    expect(state.panes['session-2']).toBeDefined()
    expect(state.focusedSessionId).toBe('session-1')
    expect(state.currentSession?.id).toBe('session-1')
  })

  it('focusPane only repoints the WS router while the pane snapshot is fresh', async () => {
    const useSessionStore = await loadSessionStore()
    await useSessionStore.getState().openPane('session-1', { focus: false })
    await useSessionStore.getState().openPane('session-2', { focus: true })

    wsSendMock.mockClear()
    fetchMock.mockClear()
    useSessionStore.getState().focusPane('session-1')

    expect(wsSendMock).toHaveBeenCalledWith('session.load', { sessionId: 'session-1' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(useSessionStore.getState().focusedSessionId).toBe('session-1')
  })

  it('focusPane refetches a stale pane snapshot', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const useSessionStore = await loadSessionStore()
      await useSessionStore.getState().openPane('session-1', { focus: false })
      await useSessionStore.getState().openPane('session-2', { focus: true })

      vi.advanceTimersByTime(2000)
      fetchResponses['/api/sessions/session-1'] = {
        session: makeSession('session-1'),
        messages: makeMessages('session-1'),
      }
      fetchMock.mockClear()

      useSessionStore.getState().focusPane('session-1')
      await vi.waitFor(() => {
        expect(useSessionStore.getState().panes['session-1']!.messages.map((m) => m.id)).toEqual([
          'session-1-user',
          'session-1-assistant',
        ])
      })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('enterSplitView does not refetch panes it just loaded, only repoints the WS router', async () => {
    localStorage.setItem('openfox:split:layout:v2', 'columns')
    const useSessionStore = await loadSessionStore()
    fetchResponses['/api/sessions/session-1'] = { session: makeSession('session-1'), messages: [] }
    fetchResponses['/api/sessions/session-2'] = { session: makeSession('session-2'), messages: [] }

    await useSessionStore.getState().enterSplitView(['session-1', 'session-2'], 'session-1')

    const restFetches = fetchMock.mock.calls.filter((c) => {
      const url = String((c as unknown[])[0])
      return url.includes('/api/sessions/session-') && !url.includes('/background-processes')
    })
    // One GET per pane for the initial load, no duplicate fetch for the focus.
    expect(restFetches).toHaveLength(2)
    const lastLoad = (wsSendMock.mock.calls as unknown as unknown[][]).filter((c) => c[0] === 'session.load').at(-1)
    expect(lastLoad).toEqual(['session.load', { sessionId: 'session-1' }])
  })

  it('enterSplitView in single mode only loads the focused pane upfront and lazy-loads others on focus', async () => {
    localStorage.setItem('openfox:split:layout:v2', 'single')
    const useSessionStore = await loadSessionStore()
    fetchResponses['/api/sessions/session-1'] = { session: makeSession('session-1'), messages: [] }
    fetchResponses['/api/sessions/session-2'] = { session: makeSession('session-2'), messages: [] }

    await useSessionStore.getState().enterSplitView(['session-1', 'session-2'], 'session-1')

    const restFetches = () =>
      fetchMock.mock.calls.filter((c) => {
        const url = String((c as unknown[])[0])
        return url.includes('/api/sessions/session-') && !url.includes('/background-processes')
      })

    expect(useSessionStore.getState().openSessionIds).toEqual(['session-1', 'session-2'])
    expect(restFetches()).toHaveLength(1)
    expect(String(restFetches()[0]![0])).toContain('session-1')

    useSessionStore.getState().focusPane('session-2')
    await vi.waitFor(() => {
      expect(restFetches()).toHaveLength(2)
      expect(useSessionStore.getState().panes['session-2']?.session?.id).toBe('session-2')
    })
  })

  it('does not send an extra session.load on the very first load of a session', async () => {
    const useSessionStore = await loadSessionStore()
    wsSendMock.mockClear()
    await useSessionStore.getState().loadSession('session-3')
    const loads = (wsSendMock.mock.calls as unknown as unknown[][]).filter((call) => call[0] === 'session.load')
    expect(loads).toHaveLength(1)
  })
})
