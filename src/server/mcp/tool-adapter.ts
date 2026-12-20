import type { Tool, ToolContext } from '../tools/types.js'
import type { LLMToolDefinition } from '../llm/types.js'
import type { McpManager } from './manager.js'
import type { McpServerState } from './types.js'
import type { ToolResult } from '../../shared/types.js'
import type { PluginToolAvailabilityContext } from '../../plugin/index.js'
import { getProject } from '../db/projects.js'
import { sanitizeToolSchema } from '../llm/schema-sanitizer.js'

function matchesProjectScope(ctx: PluginToolAvailabilityContext, projectWorkdir: string): boolean {
  if (ctx.workdir === projectWorkdir) return true
  if (ctx.projectId) {
    try {
      const project = getProject(ctx.projectId)
      if (project?.workdir === projectWorkdir) return true
    } catch {
      // DB might not be initialized in unit tests
    }
  }
  return false
}

function buildToolsForServer(mcpManager: McpManager, server: McpServerState, projectWorkdir?: string): Tool[] {
  const tools: Tool[] = []
  for (const mcpTool of server.tools) {
    if (!mcpTool.enabled) continue

    const prefixedName = `${server.name}_${mcpTool.name}`

    const definition: LLMToolDefinition = {
      type: 'function',
      function: {
        name: prefixedName,
        description: mcpTool.description ?? '',
        parameters: sanitizeToolSchema(mcpTool.inputSchema as Record<string, unknown>),
      },
    }

    tools.push({
      name: prefixedName,
      definition,
      mcpServer: server.name,
      ...(projectWorkdir
        ? { available: (ctx: PluginToolAvailabilityContext) => matchesProjectScope(ctx, projectWorkdir) }
        : {}),
      execute: async (args: Record<string, unknown>, context: ToolContext): Promise<ToolResult> => {
        const start = Date.now()
        const normalizedArgs = { ...args }
        if ('props' in normalizedArgs && !('properties' in normalizedArgs)) {
          normalizedArgs['properties'] = normalizedArgs['props']
          delete normalizedArgs['props']
        }
        const result = await mcpManager.callTool(
          server.name,
          mcpTool.name,
          normalizedArgs,
          context.signal,
          projectWorkdir,
        )
        return {
          success: result.success,
          ...(result.output ? { output: result.output } : {}),
          ...(result.error ? { error: result.error } : {}),
          durationMs: Date.now() - start,
          truncated: false,
        }
      },
    })
  }
  return tools
}

export function createMcpTools(mcpManager: McpManager): Tool[] {
  const tools: Tool[] = []

  for (const server of mcpManager.getAllServers()) {
    tools.push(...buildToolsForServer(mcpManager, server))
  }

  for (const { projectWorkdir, state } of mcpManager.getAllProjectServers()) {
    tools.push(...buildToolsForServer(mcpManager, state, projectWorkdir))
  }

  return tools
}
