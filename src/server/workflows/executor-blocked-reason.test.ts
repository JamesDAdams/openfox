/**
 * Workflow Executor – blocked reason
 *
 * A shell step routing itself to `$blocked` (e.g. `always → $blocked`) must
 * report the step, its result and its output — not "No matching transition",
 * which is reserved for a step with no matching transition at all.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { WorkflowDefinition } from './types.js'
import type { OrchestratorOptions } from '../runner/types.js'

vi.mock('../events/index.js', () => ({
  getEventStore: () => ({
    append: vi.fn(),
    getLatestSeq: vi.fn(() => 0),
    getEvents: vi.fn(() => []),
    deleteEventsAfterSeq: vi.fn(),
  }),
  getCurrentContextWindowId: vi.fn(() => undefined),
}))

vi.mock('../chat/orchestrator.js', () => ({
  runAgentTurn: vi.fn(async () => ({ returnValueResult: 'completed', returnValueContent: '' })),
  createMessageStartEvent: vi.fn(() => ({ type: 'message.start', data: {} })),
  TurnMetrics: class TurnMetrics {
    start = vi.fn()
    end = vi.fn()
    getMetrics = vi.fn(() => ({ durationMs: 0, tokenCount: 0 }))
  },
}))

vi.mock('../sub-agents/manager.js', () => ({
  executeSubAgent: vi.fn(async () => ({ content: '', result: 'success' })),
}))

vi.mock('../agents/registry.js', () => ({
  loadAllAgentsDefault: vi.fn(async () => []),
  findAgentById: vi.fn(() => undefined),
  resolveDefaultAgentId: vi.fn(() => 'planner'),
}))

vi.mock('../tools/index.js', () => ({
  getToolRegistryForAgent: vi.fn(() => ({ tools: [], definitions: [], execute: vi.fn() })),
}))

vi.mock('./shell.js', () => ({
  executeShellCommand: vi.fn(async () => ({ stdout: '', stderr: '', exitCode: 1, success: false })),
}))

vi.mock('../utils/logger.js', () => ({
  logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

vi.mock('../../shared/stats.js', () => ({
  computeSessionStats: vi.fn(() => ({ generationTokens: 0, avgGenerationSpeed: 0, responseCount: 0, llmCallCount: 0 })),
}))

vi.mock('../git/diff.js', () => ({
  formatGitDiffFiles: vi.fn(async () => '(none)'),
}))

import { executeWorkflow } from './executor.js'
import { executeShellCommand } from './shell.js'

function makeHarness() {
  const mockSessionManager: any = {
    requireSession: vi.fn(() => ({ workdir: '/tmp/test', messages: [], metadataEntries: {} })),
    setMode: vi.fn(),
    setPhase: vi.fn(),
    getEffectiveWorkdir: vi.fn().mockReturnValue('/tmp/test'),
    getProjectWorkdir: vi.fn().mockReturnValue('/tmp/test'),
    addMessage: vi.fn(),
    startWorkflow: vi.fn(),
    updateWorkflowStep: vi.fn(),
    completeWorkflow: vi.fn(),
    blockWorkflow: vi.fn(),
    waitAtStep: vi.fn(),
    resumeWorkflow: vi.fn(),
    getActiveWorkflowExecution: vi.fn(() => null),
    cancelWorkflow: vi.fn(),
  }
  const onMessage = vi.fn()
  const options: OrchestratorOptions = {
    sessionManager: mockSessionManager,
    sessionId: 'test-session',
    llmClient: { getModel: () => 'test-model' } as any,
    scope: 'auto',
    onMessage,
  }
  return { mockSessionManager, options, onMessage }
}

function shellWorkflow(transitions: WorkflowDefinition['steps'][number]['transitions']): WorkflowDefinition {
  return {
    metadata: { id: 'shell', name: 'Shell', description: '', version: '1' },
    entryStep: 'prepare',
    settings: { maxIterations: 10 },
    steps: [
      {
        id: 'prepare',
        name: 'Prepare the ticket',
        type: 'shell',
        phase: 'build',
        command: 'exit 1',
        transitions,
      },
    ],
  }
}

function blockedMessages(onMessage: ReturnType<typeof vi.fn>): string[] {
  return (onMessage.mock.calls as unknown[][])
    .map((call) => (call[0] as { payload?: { message?: { content?: string } } })?.payload?.message?.content ?? '')
    .filter((content) => typeof content === 'string' && content.startsWith('Runner blocked:'))
}

describe('blocked reason', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(executeShellCommand).mockResolvedValue({
      stdout: '',
      stderr: '[jira] the Jira MCP server entry references variables with no value anywhere: ${JIRA_API_TOKEN}',
      exitCode: 1,
      success: false,
    })
  })

  it('names the step, its result and its output when a transition routes to $blocked', async () => {
    const { options, onMessage } = makeHarness()
    const workflow = shellWorkflow([
      { when: { type: 'step_result', result: 'success' }, goto: '$done' },
      { when: { type: 'always' }, goto: '$blocked' },
    ])

    const result = await executeWorkflow(workflow, options)

    expect(result.finalAction.type).toBe('BLOCKED')
    const reason = (result.finalAction as { reason: string }).reason
    expect(reason).toContain('Prepare the ticket')
    expect(reason).toContain('failure')
    expect(reason).toContain('exit 1')
    expect(reason).toContain('${JIRA_API_TOKEN}')
    expect(reason).not.toContain('No matching transition')

    const messages = blockedMessages(onMessage)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toContain('Prepare the ticket')
    expect(messages[0]).not.toContain('No matching transition')
  })

  it('keeps "No matching transition" when no transition matches at all', async () => {
    const { options, onMessage } = makeHarness()
    const workflow = shellWorkflow([{ when: { type: 'step_result', result: 'success' }, goto: '$done' }])

    const result = await executeWorkflow(workflow, options)

    expect(result.finalAction.type).toBe('BLOCKED')
    expect((result.finalAction as { reason: string }).reason).toBe('No matching transition')
    expect(blockedMessages(onMessage)[0]).toContain('No matching transition')
  })
})
