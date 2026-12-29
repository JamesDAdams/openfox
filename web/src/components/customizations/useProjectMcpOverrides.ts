import { useResourceWhen } from '../../hooks/useResource'
import { saveWorkspaceConfig, workspaceConfigResource, type McpServerInfo } from '../../lib/resources'

type McpOverride = { disabled?: boolean; disabledTools?: string[] }

/**
 * Project MCP config: the same `mcpOverrides` the project settings modal edits.
 * The Customizations panel and project settings therefore always agree.
 */
export function useProjectMcpOverrides(workdir?: string) {
  const { data } = useResourceWhen(Boolean(workdir), workspaceConfigResource, workdir ?? '')
  const overrides: Record<string, McpOverride> = data?.mcpOverrides ?? {}

  const write = async (mcpOverrides: Record<string, McpOverride>) => {
    if (!workdir) return
    workspaceConfigResource.write({ ...(data ?? {}), mcpOverrides }, workdir)
    try {
      await saveWorkspaceConfig(workdir, { mcpOverrides })
    } catch {
      await workspaceConfigResource.refresh(workdir)
    }
  }

  const setOverride = (name: string, patch: McpOverride) =>
    write({ ...overrides, [name]: { ...overrides[name], ...patch } })

  const isServerDisabled = (server: McpServerInfo) => {
    const override = overrides[server.name]
    return override?.disabled !== undefined ? override.disabled : server.config.disabled === true
  }

  const isToolDisabled = (serverName: string, toolName: string) =>
    overrides[serverName]?.disabledTools?.includes(toolName) ?? false

  return {
    isServerDisabled,
    isToolDisabled,
    setServerDisabled: (name: string, disabled: boolean) => setOverride(name, { disabled }),
    setToolDisabled: (serverName: string, toolName: string, disabled: boolean) => {
      const current = overrides[serverName]?.disabledTools ?? []
      const next = disabled ? [...new Set([...current, toolName])] : current.filter((t) => t !== toolName)
      return setOverride(serverName, { disabledTools: next.length > 0 ? next : undefined })
    },
    setAllToolsDisabled: (server: McpServerInfo, disabled: boolean) =>
      setOverride(server.name, { disabledTools: disabled ? server.tools.map((tool) => tool.name) : undefined }),
  }
}
