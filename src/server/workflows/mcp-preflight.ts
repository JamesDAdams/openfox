/**
 * MCP preflight for workflow launches.
 *
 * Verifies that every MCP server a workflow needs is usable before the first
 * step runs, so a misconfigured server surfaces as one clear message instead of
 * a mid-workflow failure. The required set is declared in
 * `metadata.mcpServers` and completed by the servers whose tools are listed in
 * the `allowedTools` of the agents the workflow steps reference.
 */

import type { WorkflowDefinition } from './types.js'
import type { McpServerState } from '../mcp/types.js'
import type { AgentDefinition } from '../agents/types.js'
import { serverT } from '../i18n.js'
import { placeholderVarNames } from '../mcp/placeholders.js'
import { getBuiltInToolNames } from '../tools/index.js'
import { OPTIONAL_PLUGIN_TOOLS } from '../tools/tool-policy.js'
import { resolveDefaultAgentId } from '../agents/registry.js'

export interface McpPreflightIssue {
  server: string
  /** Already localized reason, e.g. "unresolved variables ${JIRA_API_TOKEN}" */
  reason: string
  /** Agent ids whose `allowedTools` pulled this server in (absent when declared in metadata). */
  requiredBy?: string[]
}

/** `${VAR}` names referenced by a server config that the process env cannot supply. */
export function unresolvedPlaceholders(
  config: McpServerState['config'],
  env: Record<string, string | undefined> = process.env,
): string[] {
  const strings: string[] = []
  const push = (value: unknown): void => {
    if (typeof value === 'string') strings.push(value)
    else if (Array.isArray(value)) value.forEach(push)
    else if (value && typeof value === 'object') Object.values(value).forEach(push)
  }
  push(config.env)
  push(config.url)
  push(config.args)
  push(config.headers)

  const missing = new Set<string>()
  for (const text of strings) {
    for (const name of placeholderVarNames(text)) {
      if (env[name] === undefined || env[name] === '') missing.add(name)
    }
  }
  return [...missing].sort()
}

/**
 * Servers a workflow's step agents need (`<server>_<tool>` in `allowedTools`,
 * built-in tools excluded), mapped to the agent ids that reference them.
 */
export function inferredMcpServers(
  workflow: WorkflowDefinition,
  agents: AgentDefinition[],
  knownServerNames: string[],
  defaultAgentId: string = resolveDefaultAgentId(),
): Map<string, string[]> {
  const builtIn = getBuiltInToolNames()
  const byServer = new Map<string, string[]>()

  const agentIds = new Set<string>()
  for (const step of workflow.steps ?? []) {
    if (step.type === 'agent') {
      agentIds.add(step.agentId ?? defaultAgentId)
    } else if (step.type === 'sub_agent') {
      agentIds.add(step.subAgentType)
    } else if (step.type === 'parallel') {
      for (const child of step.children) {
        if (child.type === 'sub_agent') agentIds.add(child.subAgentType)
      }
    }
  }

  for (const agentId of agentIds) {
    const agent = agents.find((a) => a.metadata.id === agentId)
    const mcpTools = (agent?.metadata.allowedTools ?? []).filter(
      (tool) => !builtIn.has(tool) && !OPTIONAL_PLUGIN_TOOLS.has(tool),
    )
    for (const server of knownServerNames) {
      if (!mcpTools.some((tool) => tool.startsWith(`${server}_`))) continue
      const users = byServer.get(server) ?? []
      if (!users.includes(agentId)) users.push(agentId)
      byServer.set(server, users)
    }
  }

  return byServer
}

/** Servers a workflow needs: declared ones plus those inferred from its steps' agents. */
export function requiredMcpServers(
  workflow: WorkflowDefinition,
  agents: AgentDefinition[],
  knownServerNames: string[],
  defaultAgentId: string = resolveDefaultAgentId(),
): string[] {
  const required = new Set(workflow.metadata.mcpServers ?? [])
  for (const server of inferredMcpServers(workflow, agents, knownServerNames, defaultAgentId).keys()) {
    required.add(server)
  }
  return [...required]
}

export interface McpPreflightInput {
  workflow: WorkflowDefinition
  /** Global + project MCP servers of the session, as `mcpManager.getAllServers(workdir)`. */
  servers: McpServerState[]
  /** Server names disabled for this session (project overrides included). */
  disabledServers: string[]
  agents: AgentDefinition[]
  /** Default agent for `agent` steps without an explicit `agentId`. */
  defaultAgentId?: string
  env?: Record<string, string | undefined>
}

/** Every reason the workflow cannot start, empty when all required servers are usable. */
export function preflightWorkflowMcpServers(input: McpPreflightInput): McpPreflightIssue[] {
  const { workflow, servers, disabledServers, agents } = input
  const defaultAgentId = input.defaultAgentId ?? resolveDefaultAgentId()
  const knownServerNames = servers.map((s) => s.name)
  const inferred = inferredMcpServers(workflow, agents, knownServerNames, defaultAgentId)
  const required = requiredMcpServers(workflow, agents, knownServerNames, defaultAgentId)
  const byName = new Map(servers.map((s) => [s.name, s]))
  const disabled = new Set(disabledServers)
  const issues: McpPreflightIssue[] = []
  const push = (issue: McpPreflightIssue): void => {
    const requiredBy = inferred.get(issue.server)
    issues.push(requiredBy ? { ...issue, requiredBy } : issue)
  }

  for (const name of required) {
    const state = byName.get(name)
    if (!state) {
      push({
        server: name,
        reason: serverT({
          en: 'not configured (no MCP server with this name)',
          fr: 'non configuré (aucun serveur MCP de ce nom)',
        }),
      })
      continue
    }
    if (disabled.has(name) || state.config.disabled) {
      push({
        server: name,
        reason: serverT({ en: 'disabled', fr: 'désactivé' }),
      })
      continue
    }
    const missingVars = unresolvedPlaceholders(state.config, input.env)
    if (missingVars.length > 0) {
      push({
        server: name,
        reason: serverT(
          { en: 'unresolved variables {{vars}}', fr: 'variables non résolues {{vars}}' },
          { vars: missingVars.map((v) => `\${${v}}`).join(', ') },
        ),
      })
      continue
    }
    if (state.status !== 'connected') {
      push({
        server: name,
        reason:
          state.status === 'disconnected'
            ? serverT({ en: 'not connected', fr: 'non connecté' })
            : serverT(
                { en: 'connection failed{{detail}}', fr: 'échec de connexion{{detail}}' },
                { detail: state.error ? `: ${state.error}` : '' },
              ),
      })
    }
  }

  return issues
}

/** One user-facing message listing every faulty required MCP server. */
export function formatMcpPreflightError(workflowName: string, issues: McpPreflightIssue[]): string {
  // One line per server joined by ` · ` — the launch error lands in the chat
  // error block, which renders plain text without preserving newlines.
  const parts = issues.map((issue) => {
    const via = issue.requiredBy?.length ? ` (used by agent: ${issue.requiredBy.join(', ')})` : ''
    return `${issue.server}: ${issue.reason}${via}`
  })
  return serverT(
    {
      en: 'Workflow "{{workflow}}" cannot start — fix these MCP servers first: {{issues}}',
      fr: 'Le workflow « {{workflow}} » ne peut pas démarrer — corrigez d’abord ces serveurs MCP : {{issues}}',
    },
    { workflow: workflowName, issues: parts.join(' · ') },
  )
}
