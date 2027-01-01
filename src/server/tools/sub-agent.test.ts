import { describe, it, expect, vi, beforeEach } from 'vitest'
import { callSubAgentTool } from './sub-agent.js'
import type { ToolContext } from './types.js'
import type { SessionManager } from '../session/index.js'
import type { LLMClientWithModel } from '../llm/client.js'

const { executeSubAgentMock } = vi.hoisted(() => ({
  executeSubAgentMock: vi.fn(),
}))

vi.mock('../sub-agents/manager.js', () => ({
  executeSubAgent: executeSubAgentMock,
}))

describe('call_sub_agent tool', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    executeSubAgentMock.mockResolvedValue({ content: 'Done successfully', result: 'success' })
  })

  it('should have correct tool definition', () => {
    expect(callSubAgentTool.name).toBe('call_sub_agent')
    expect(callSubAgentTool.definition.type).toBe('function')
    expect(callSubAgentTool.definition.function.name).toBe('call_sub_agent')

    const params = callSubAgentTool.definition.function.parameters as any
    expect(params.properties.subAgentType.type).toBe('string')
    expect(params.properties.prompt.type).toBe('string')
    expect(params.properties.subAgentId.type).toBe('string')
    expect(params.required).toContain('subAgentType')
    expect(params.required).toContain('prompt')
    expect(params.required).not.toContain('subAgentId')
  })

  it('should reject unknown sub-agent types', async () => {
    const context: ToolContext = {
      sessionManager: { getProjectWorkdir: () => '/tmp/test' } as unknown as SessionManager,
      workdir: '/tmp/test',
      sessionId: 'test-session',
      signal: undefined,
      lspManager: undefined,
      onEvent: vi.fn(),
      onProgress: vi.fn(),
    }

    const result = await callSubAgentTool.execute({ subAgentType: 'unknown_type' as any, prompt: 'test' }, context)

    expect(result.success).toBe(false)
    expect(result.error).toContain('Unknown sub-agent type')
  })

  it('should require both subAgentType and prompt parameters', async () => {
    const context: ToolContext = {
      sessionManager: { getProjectWorkdir: () => '/tmp/test' } as unknown as SessionManager,
      workdir: '/tmp/test',
      sessionId: 'test-session',
      signal: undefined,
      lspManager: undefined,
      onEvent: vi.fn(),
      onProgress: vi.fn(),
    }

    const result = await callSubAgentTool.execute({ subAgentType: 'verifier' } as any, context)

    expect(result.success).toBe(false)
    expect(result.error).toContain('Missing required parameter')
  })

  it('passes explicit subAgentId to executeSubAgent when resuming', async () => {
    const mockSessionManager = {
      getProjectWorkdir: vi.fn().mockReturnValue('/tmp/test'),
      getLastInterruptedSubAgentForType: vi.fn(),
      clearInterruptedSubAgent: vi.fn(),
      recordInterruptedSubAgent: vi.fn(),
    } as unknown as SessionManager

    const mockLLMClient = {
      getModel: () => 'test-model',
    } as unknown as LLMClientWithModel

    const context: ToolContext = {
      sessionManager: mockSessionManager,
      workdir: '/tmp/test',
      sessionId: 'test-session',
      llmClient: mockLLMClient,
      signal: undefined,
      lspManager: undefined,
      onEvent: vi.fn(),
      onProgress: vi.fn(),
    }

    const result = await callSubAgentTool.execute(
      { subAgentType: 'verifier', prompt: 'Continue verification', subAgentId: 'prev-id-456' },
      context,
    )

    expect(result.success).toBe(true)
    expect(executeSubAgentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        subAgentType: 'verifier',
        subAgentId: 'prev-id-456',
        prompt: 'Continue verification',
      }),
    )
    expect(mockSessionManager.clearInterruptedSubAgent).toHaveBeenCalledWith('test-session', 'prev-id-456')
  })

  it('auto-resumes last interrupted sub-agent when prompt indicates continuation without subAgentId', async () => {
    const mockSessionManager = {
      getProjectWorkdir: vi.fn().mockReturnValue('/tmp/test'),
      clearInterruptedSubAgent: vi.fn(),
      recordInterruptedSubAgent: vi.fn(),
    } as unknown as SessionManager

    const mockLLMClient = {
      getModel: () => 'test-model',
    } as unknown as LLMClientWithModel

    // The resume decision lives in executeSubAgent now — the tool just forwards
    // whatever run id the manager resolved and reports a resumed run.
    executeSubAgentMock.mockResolvedValue({
      content: 'Done successfully',
      result: 'success',
      subAgentId: 'auto-resume-id-789',
      resumed: true,
    })

    const context: ToolContext = {
      sessionManager: mockSessionManager,
      workdir: '/tmp/test',
      sessionId: 'test-session',
      llmClient: mockLLMClient,
      signal: undefined,
      lspManager: undefined,
      onEvent: vi.fn(),
      onProgress: vi.fn(),
    }

    const result = await callSubAgentTool.execute(
      { subAgentType: 'explorer', prompt: 'Please continue where you left off' },
      context,
    )

    expect(result.success).toBe(true)
    expect(executeSubAgentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        subAgentType: 'explorer',
        prompt: 'Please continue where you left off',
      }),
    )
    expect(executeSubAgentMock).toHaveBeenCalledWith(expect.not.objectContaining({ subAgentId: expect.anything() }))
    expect(mockSessionManager.clearInterruptedSubAgent).toHaveBeenCalledWith('test-session', 'auto-resume-id-789')
    // The implicit resume must be surfaced so the caller knows a prior context was reattached.
    expect(result.metadata).toEqual({
      autoResumed: true,
      subAgentId: 'auto-resume-id-789',
      subAgentType: 'explorer',
    })
    // metadata is not rendered into the tool result, so the model only learns
    // about the reattached context from the output text.
    expect(result.output).toContain('Resumed interrupted explorer run auto-resume-id-789')
    expect(result.output).toContain('Done successfully')
    executeSubAgentMock.mockResolvedValue({ content: 'Done successfully', result: 'success' })
  })

  it('reports the interrupted run id carried on the manager error without recording a duplicate', async () => {
    const mockSessionManager = {
      getProjectWorkdir: vi.fn().mockReturnValue('/tmp/test'),
      getLastInterruptedSubAgentForType: vi.fn(),
      clearInterruptedSubAgent: vi.fn(),
      recordInterruptedSubAgent: vi.fn(),
    } as unknown as SessionManager

    const mockLLMClient = {
      getModel: () => 'test-model',
    } as unknown as LLMClientWithModel

    // executeSubAgent records the interruption itself and tags the thrown error
    // with the run id it actually used (the caller never knows that id).
    const abortError = Object.assign(new Error('Aborted'), { subAgentId: 'interrupted-sub-id' })
    executeSubAgentMock.mockRejectedValue(abortError)

    const context: ToolContext = {
      sessionManager: mockSessionManager,
      workdir: '/tmp/test',
      sessionId: 'test-session',
      llmClient: mockLLMClient,
      signal: undefined,
      lspManager: undefined,
      onEvent: vi.fn(),
      onProgress: vi.fn(),
    }

    const result = await callSubAgentTool.execute({ subAgentType: 'verifier', prompt: 'Verify everything' }, context)

    expect(result.success).toBe(false)
    expect(result.error).toContain('interrupted-sub-id')
    expect(result.error).toContain('verifier')
    expect(result.error).toContain('call_sub_agent with subAgentId')
    expect(result.error).toContain('Do NOT relaunch a new sub-agent from scratch')
    expect(result.metadata).toMatchObject({
      interrupted: true,
      subAgentId: 'interrupted-sub-id',
      subAgentType: 'verifier',
    })
    // No second record here: a duplicate would stack a phantom id on top of the
    // real one and poison the next auto-resume.
    expect(mockSessionManager.recordInterruptedSubAgent).not.toHaveBeenCalled()
  })
})
