/**
 * Workflow MCP preflight tests.
 */

import { describe, it, expect } from 'vitest'
import type { WorkflowDefinition } from './types.js'
import type { McpServerState } from '../mcp/types.js'
import type { AgentDefinition } from '../agents/types.js'
import {
  formatMcpPreflightError,
  preflightWorkflowMcpServers,
  requiredMcpServers,
  unresolvedPlaceholders,
} from './mcp-preflight.js'

function workflow(overrides: Partial<WorkflowDefinition['metadata']> = {}): WorkflowDefinition {
  return {
    metadata: {
      id: 'us-to-mr',
      name: 'US to MR',
      description: '',
      version: '1',
      ...overrides,
    },
    entryStep: 'fetch',
    settings: { maxIterations: 10 },
    steps: [
      {
        id: 'fetch',
        name: 'Fetch',
        type: 'shell',
        phase: 'build',
        command: 'true',
        transitions: [{ when: { type: 'always' }, goto: '$done' }],
      },
    ],
  }
}

function server(overrides: Partial<McpServerState> & { name: string }): McpServerState {
  return {
    config: { transport: 'stdio', command: 'uvx', args: ['mcp-atlassian'], ...overrides.config },
    status: 'connected',
    tools: [],
    estimatedTokens: 0,
    ...overrides,
  }
}

function agent(id: string, allowedTools: string[]): AgentDefinition {
  return {
    metadata: { id, name: id, description: '', subagent: false, allowedTools },
    prompt: '',
  }
}

describe('unresolvedPlaceholders', () => {
  it('lists `${VAR}` names missing from the env, across env/args/url/headers', () => {
    const config = {
      transport: 'stdio' as const,
      command: 'uvx',
      args: ['--token', '${ARG_TOKEN}'],
      env: { JIRA_USERNAME: '${JIRA_USERNAME}', JIRA_API_TOKEN: '${JIRA_API_TOKEN}' },
    }
    expect(unresolvedPlaceholders(config, { JIRA_USERNAME: 'me@example.com' })).toEqual(['ARG_TOKEN', 'JIRA_API_TOKEN'])
  })

  it('returns nothing when every placeholder resolves', () => {
    const config = {
      transport: 'stdio' as const,
      env: { JIRA_USERNAME: '${JIRA_USERNAME}' },
    }
    expect(unresolvedPlaceholders(config, { JIRA_USERNAME: 'me' })).toEqual([])
  })

  it('also detects the {env:VAR} form used by APM / project MCP configs', () => {
    const config = {
      transport: 'stdio' as const,
      env: { JIRA_API_TOKEN: '{env:JIRA_API_TOKEN}' },
    }
    expect(unresolvedPlaceholders(config, {})).toEqual(['JIRA_API_TOKEN'])
  })
})

describe('requiredMcpServers', () => {
  it('includes metadata.mcpServers and servers inferred from step agents allowedTools', () => {
    const wf: WorkflowDefinition = {
      ...workflow({ mcpServers: ['jira'] }),
      steps: [
        {
          id: 'plan',
          name: 'Plan',
          type: 'agent',
          phase: 'build',
          agentId: 'planner',
          transitions: [{ when: { type: 'always' }, goto: '$done' }],
        },
      ],
    }
    const agents = [agent('planner', ['read_file', 'gdt-flutter-mcp_semantic_search'])]
    expect(requiredMcpServers(wf, agents, ['jira', 'gdt-flutter-mcp', 'gitlab']).sort()).toEqual([
      'gdt-flutter-mcp',
      'jira',
    ])
  })

  it('does not mistake built-in tools for MCP servers (web_fetch is not a "web" MCP server)', () => {
    const wf: WorkflowDefinition = {
      ...workflow(),
      steps: [
        {
          id: 'plan',
          name: 'Plan',
          type: 'agent',
          phase: 'build',
          agentId: 'planner',
          transitions: [{ when: { type: 'always' }, goto: '$done' }],
        },
      ],
    }
    const agents = [agent('planner', ['web_fetch', 'session_metadata', 'project_tasks', 'read_file'])]
    expect(requiredMcpServers(wf, agents, ['web', 'session', 'project'])).toEqual([])
  })

  it('resolves an agent step without agentId through the configured default agent', () => {
    const wf: WorkflowDefinition = {
      ...workflow(),
      steps: [
        {
          id: 'plan',
          name: 'Plan',
          type: 'agent',
          phase: 'build',
          transitions: [{ when: { type: 'always' }, goto: '$done' }],
        },
      ],
    }
    const agents = [agent('custom-default', ['jira_jira_get_issue'])]
    expect(requiredMcpServers(wf, agents, ['jira'], 'custom-default')).toEqual(['jira'])
  })
})

describe('preflightWorkflowMcpServers', () => {
  it('passes when every required server is connected, enabled and fully resolved', () => {
    const issues = preflightWorkflowMcpServers({
      workflow: workflow({ mcpServers: ['jira'] }),
      servers: [server({ name: 'jira', config: { transport: 'stdio', env: { JIRA_URL: 'https://x' } } })],
      disabledServers: [],
      agents: [],
      env: {},
    })
    expect(issues).toEqual([])
  })

  it('reports a required server that is not configured', () => {
    const issues = preflightWorkflowMcpServers({
      workflow: workflow({ mcpServers: ['jira'] }),
      servers: [],
      disabledServers: [],
      agents: [],
      env: {},
    })
    expect(issues).toHaveLength(1)
    expect(issues[0]!.server).toBe('jira')
    expect(issues[0]!.reason).toContain('not configured')
  })

  it('reports a required server disabled by the session', () => {
    const issues = preflightWorkflowMcpServers({
      workflow: workflow({ mcpServers: ['jira'] }),
      servers: [server({ name: 'jira' })],
      disabledServers: ['jira'],
      agents: [],
      env: {},
    })
    expect(issues[0]!.reason).toContain('disabled')
  })

  it('reports unresolved ${VAR} placeholders even when the server is connected', () => {
    const issues = preflightWorkflowMcpServers({
      workflow: workflow({ mcpServers: ['jira'] }),
      servers: [
        server({
          name: 'jira',
          config: {
            transport: 'stdio',
            env: { JIRA_USERNAME: '${JIRA_USERNAME}', JIRA_API_TOKEN: '${JIRA_API_TOKEN}' },
          },
        }),
      ],
      disabledServers: [],
      agents: [],
      env: {},
    })
    expect(issues).toHaveLength(1)
    expect(issues[0]!.reason).toContain('${JIRA_API_TOKEN}')
    expect(issues[0]!.reason).toContain('${JIRA_USERNAME}')
  })

  it('reports a required server in error with its connection error', () => {
    const issues = preflightWorkflowMcpServers({
      workflow: workflow({ mcpServers: ['figma'] }),
      servers: [
        server({
          name: 'figma',
          config: { transport: 'http', url: 'https://mcp.figma.com/mcp' },
          status: 'error',
          error: 'fetch failed',
        }),
      ],
      disabledServers: [],
      agents: [],
      env: {},
    })
    expect(issues[0]!.reason).toContain('fetch failed')
  })

  it('reports a required server that is not connected yet', () => {
    const issues = preflightWorkflowMcpServers({
      workflow: workflow({ mcpServers: ['jira'] }),
      servers: [server({ name: 'jira', status: 'disconnected' })],
      disabledServers: [],
      agents: [],
      env: {},
    })
    expect(issues[0]!.reason).toContain('not connected')
  })
})

describe('formatMcpPreflightError', () => {
  it('names the workflow and every faulty server', () => {
    const message = formatMcpPreflightError('US to MR', [
      { server: 'jira', reason: 'unresolved variables ${JIRA_API_TOKEN}' },
      { server: 'figma', reason: 'connection failed: fetch failed' },
    ])
    expect(message).toContain('US to MR')
    expect(message).toContain('jira: unresolved variables ${JIRA_API_TOKEN}')
    expect(message).toContain('figma: connection failed: fetch failed')
  })

  it('stays on one line (the chat error block does not preserve newlines)', () => {
    const message = formatMcpPreflightError('US to MR', [
      { server: 'jira', reason: 'disabled' },
      { server: 'figma', reason: 'connection failed: fetch failed' },
    ])
    expect(message).not.toContain('\n')
    expect(message).toContain('jira: disabled · figma: connection failed: fetch failed')
  })

  it('says which agent pulled an inferred server in', () => {
    const message = formatMcpPreflightError('US to MR', [
      { server: 'jira', reason: 'disabled', requiredBy: ['jira_agent'] },
    ])
    expect(message).toContain('jira: disabled (used by agent: jira_agent)')
  })
})
