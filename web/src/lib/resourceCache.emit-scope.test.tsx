// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { useResource } from '../hooks/useResource'
import { clearCache, resource, write } from '../lib/resourceCache'
import { useSessionStore } from '../stores/session'
import { ChatFeedItems } from '../components/plan/ChatFeedItems'
import { SessionScopeProvider } from '../stores/session/session-scope'
import type { DisplayItem } from '../components/plan/groupMessages'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const asResource = (name: string) =>
  resource<string, []>({ key: () => `noop:${name}`, fetch: async () => name, maxAgeMs: 0 })

describe('resource cache emit scope — no render loop across panes', () => {
  beforeEach(() => {
    clearCache()
  })

  it('does not re-render an untouched key when another key settles', async () => {
    const a = asResource('a')
    const b = asResource('b')
    let aRenders = 0

    function Leaf() {
      useResource(a)
      aRenders++
      return null
    }
    function Other() {
      useResource(b)
      return null
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(
        <>
          <Leaf />
          <Other />
        </>,
      )
    })
    const aAfterMount = aRenders
    await act(async () => {
      // A cache event on another key must not rebuild this key's snapshot —
      // otherwise every mounted useResource consumer re-renders on every
      // cache event and the cascade trips React's nested-update limit.
      write('noop:unrelated', 'x')
    })
    expect(aRenders).toBe(aAfterMount)
  })

  it('mounts two scoped panes with sub-agent ask_user blocks without an update-depth loop', async () => {
    const errors: string[] = []
    const origError = console.error
    console.error = (...args: unknown[]) => {
      errors.push(String(args[0]))
    }

    const askMsg = (id: string, subId: string) => ({
      id,
      role: 'assistant' as const,
      content: '',
      timestamp: '2026-01-01T00:00:00.000Z',
      isStreaming: false,
      subAgentId: subId,
      subAgentType: 'explorer',
      toolCalls: [{ id: `call-${subId}`, name: 'ask_user', arguments: { question: 'Which branch?' } }],
    })

    const itemsFor = (subId: string): DisplayItem[] => [
      { type: 'subagent', subAgentId: subId, subAgentType: 'explorer', messages: [askMsg(`m-${subId}`, subId)] },
    ]

    useSessionStore.setState({
      currentSession: { id: 's1', workdir: '/tmp' } as never,
      focusedSessionId: 's1',
      panes: {
        s1: {
          session: { id: 's1', workdir: '/tmp' } as never,
          messages: [],
          hiddenCount: 0,
          currentTodos: [],
          contextState: null,
          subAgentContextStates: {},
          pendingPathConfirmations: [],
          pendingQuestions: [
            { callId: 'call-sa-1', question: 'Which branch?', type: 'text', options: undefined, source: 'agent' },
          ],
          visionFallbackByMessage: {},
          queuedMessages: [],
          abortInProgress: false,
          restoredInput: null,
          activeWorkflowExecution: null,
          gitStatus: null,
          error: null,
          llmRetry: null,
          liveTurnStats: null,
          sessionStats: null,
        },
        s2: {
          session: { id: 's2', workdir: '/tmp' } as never,
          messages: [],
          hiddenCount: 0,
          currentTodos: [],
          contextState: null,
          subAgentContextStates: {},
          pendingPathConfirmations: [],
          pendingQuestions: [
            { callId: 'call-sa-2', question: 'Which branch?', type: 'text', options: undefined, source: 'agent' },
          ],
          visionFallbackByMessage: {},
          queuedMessages: [],
          abortInProgress: false,
          restoredInput: null,
          activeWorkflowExecution: null,
          gitStatus: null,
          error: null,
          llmRetry: null,
          liveTurnStats: null,
          sessionStats: null,
        },
      },
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(
        <>
          <SessionScopeProvider value="s1">
            <ChatFeedItems displayItems={itemsFor('sa-1')} sessionId="s1" />
          </SessionScopeProvider>
          <SessionScopeProvider value="s2">
            <ChatFeedItems displayItems={itemsFor('sa-2')} sessionId="s2" />
          </SessionScopeProvider>
        </>,
      )
    })
    console.error = origError

    expect(errors.filter((e) => e.includes('Maximum update depth'))).toHaveLength(0)
    expect(container.querySelectorAll('[data-testid="subagent-header"]')).toHaveLength(2)
  })
})
