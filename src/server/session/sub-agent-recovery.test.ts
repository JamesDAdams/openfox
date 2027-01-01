import { describe, it, expect } from 'vitest'
import type { StoredEvent } from '../events/types.js'
import { findInterruptedSubAgentsFromEvents } from './sub-agent-recovery.js'

function stored(seq: number, type: string, data: unknown, timestamp = Date.now()): StoredEvent {
  return { seq, timestamp, sessionId: 's-1', type, data } as unknown as StoredEvent
}

describe('sub-agent-recovery', () => {
  describe('findInterruptedSubAgentsFromEvents', () => {
    it('returns empty array when there are no events', () => {
      expect(findInterruptedSubAgentsFromEvents([])).toEqual([])
    })

    it('identifies an interrupted sub-agent that never completed', () => {
      const events = [
        stored(1, 'message.start', {
          messageId: 'prompt-1',
          role: 'user',
          content: 'Find files in src',
          subAgentId: 'sa-1',
          subAgentType: 'explorer',
          messageKind: 'auto-prompt',
        }),
        stored(2, 'message.start', {
          messageId: 'asst-1',
          role: 'assistant',
          subAgentId: 'sa-1',
          subAgentType: 'explorer',
        }),
        stored(3, 'tool.call', {
          messageId: 'asst-1',
          toolCall: { id: 'tc-1', name: 'read_file' },
        }),
        stored(4, 'chat.done', {
          messageId: 'asst-1',
          agentType: 'sub-agent',
          reason: 'stopped',
        }),
      ]

      const interrupted = findInterruptedSubAgentsFromEvents(events)
      expect(interrupted).toHaveLength(1)
      expect(interrupted[0]).toMatchObject({
        subAgentId: 'sa-1',
        subAgentType: 'explorer',
        prompt: 'Find files in src',
      })
    })

    it('excludes sub-agents that completed via return_value', () => {
      const events = [
        stored(1, 'message.start', {
          messageId: 'prompt-1',
          role: 'user',
          content: 'Find files in src',
          subAgentId: 'sa-1',
          subAgentType: 'explorer',
        }),
        stored(2, 'message.start', {
          messageId: 'asst-1',
          role: 'assistant',
          subAgentId: 'sa-1',
          subAgentType: 'explorer',
        }),
        stored(3, 'tool.call', {
          messageId: 'asst-1',
          toolCall: { id: 'tc-1', name: 'return_value' },
        }),
        stored(4, 'chat.done', {
          messageId: 'asst-1',
          agentType: 'sub-agent',
          reason: 'complete',
        }),
      ]

      const interrupted = findInterruptedSubAgentsFromEvents(events)
      expect(interrupted).toHaveLength(0)
    })

    it('tracks multiple sub-agents and identifies only interrupted ones', () => {
      const events = [
        // Sub-agent 1: completed
        stored(1, 'message.start', {
          messageId: 'prompt-1',
          role: 'user',
          content: 'Task 1',
          subAgentId: 'sa-1',
          subAgentType: 'explorer',
        }),
        stored(2, 'message.start', {
          messageId: 'asst-1',
          role: 'assistant',
          subAgentId: 'sa-1',
          subAgentType: 'explorer',
        }),
        stored(3, 'tool.call', {
          messageId: 'asst-1',
          toolCall: { id: 'tc-1', name: 'return_value' },
        }),
        stored(4, 'chat.done', {
          messageId: 'asst-1',
          agentType: 'sub-agent',
          reason: 'complete',
        }),
        // Sub-agent 2: interrupted
        stored(5, 'message.start', {
          messageId: 'prompt-2',
          role: 'user',
          content: 'Task 2',
          subAgentId: 'sa-2',
          subAgentType: 'code_reviewer',
        }),
        stored(6, 'message.start', {
          messageId: 'asst-2',
          role: 'assistant',
          subAgentId: 'sa-2',
          subAgentType: 'code_reviewer',
        }),
        stored(7, 'chat.done', {
          messageId: 'asst-2',
          agentType: 'sub-agent',
          reason: 'stopped',
        }),
      ]

      const interrupted = findInterruptedSubAgentsFromEvents(events)
      expect(interrupted).toHaveLength(1)
      expect(interrupted[0]?.subAgentId).toBe('sa-2')
      expect(interrupted[0]?.subAgentType).toBe('code_reviewer')
    })

    it('does not resurrect stale sub-agents from past completed turns', () => {
      const events = [
        // Turn 1: sub-agent interrupted, but top-level turn finished complete
        stored(1, 'message.start', {
          messageId: 'u1',
          role: 'user',
          content: 'Search code',
        }),
        stored(2, 'message.start', {
          messageId: 'prompt-1',
          role: 'user',
          content: 'Search',
          subAgentId: 'old-sa',
          subAgentType: 'explorer',
        }),
        stored(3, 'chat.done', {
          messageId: 'asst-1',
          agentType: 'sub-agent',
          reason: 'stopped',
        }),
        stored(4, 'chat.done', {
          messageId: 'asst-1',
          reason: 'complete',
        }),
        // Turn 2: normal user message
        stored(5, 'message.start', {
          messageId: 'u2',
          role: 'user',
          content: 'What is the date today?',
        }),
      ]

      const interrupted = findInterruptedSubAgentsFromEvents(events)
      expect(interrupted).toHaveLength(0)
    })

    it('finds an interrupted sub-agent whose messages were consolidated into turn.snapshot', () => {
      const events = [
        stored(1, 'session.initialized', { contextWindowId: 'win-1' }, 1000),
        stored(
          2,
          'turn.snapshot',
          {
            messages: [
              {
                id: 'sa-prompt',
                role: 'user',
                content: 'Review the git diff',
                timestamp: 2000,
                subAgentId: 'sa-snap-1',
                subAgentType: 'code_reviewer',
                messageKind: 'auto-prompt',
              },
              {
                id: 'sa-call',
                role: 'assistant',
                content: '',
                timestamp: 2500,
                subAgentId: 'sa-snap-1',
                subAgentType: 'code_reviewer',
                toolCalls: [
                  {
                    id: 'tc-1',
                    name: 'run_command',
                    arguments: { command: 'git status' },
                    result: { success: true, output: 'M file.ts', durationMs: 5, truncated: false },
                  },
                ],
              },
            ],
          },
          3000,
        ),
        stored(3, 'message.start', { messageId: 'u-cont', role: 'user', content: 'continue' }, 4000),
      ]

      const interrupted = findInterruptedSubAgentsFromEvents(events)
      expect(interrupted).toHaveLength(1)
      expect(interrupted[0]).toEqual({
        subAgentId: 'sa-snap-1',
        subAgentType: 'code_reviewer',
        prompt: 'Review the git diff',
        interruptedAt: 2500,
      })
    })

    it('excludes a snapshot sub-agent that called return_value', () => {
      const events = [
        stored(
          1,
          'turn.snapshot',
          {
            messages: [
              {
                id: 'sa-call',
                role: 'assistant',
                content: '',
                timestamp: 1000,
                subAgentId: 'sa-done',
                subAgentType: 'code_reviewer',
                toolCalls: [{ id: 'tc-1', name: 'return_value', arguments: {} }],
              },
            ],
          },
          2000,
        ),
      ]
      expect(findInterruptedSubAgentsFromEvents(events)).toEqual([])
    })

    it('excludes a snapshot sub-agent when a top-level turn completed after the snapshot', () => {
      const events = [
        stored(
          1,
          'turn.snapshot',
          {
            messages: [
              {
                id: 'sa-call',
                role: 'assistant',
                content: '',
                timestamp: 1000,
                subAgentId: 'sa-old',
                subAgentType: 'code_reviewer',
              },
            ],
          },
          2000,
        ),
        stored(2, 'chat.done', { messageId: 'm-top', reason: 'complete' }, 3000),
      ]
      expect(findInterruptedSubAgentsFromEvents(events)).toEqual([])
    })
  })
})
