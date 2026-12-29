import { useResourceWhen } from '../../hooks/useResource'
import {
  projectMcpServersResource,
  sessionMcpOverridesResource,
  setSessionMcpDisabledServers,
  type McpServerInfo,
} from '../../lib/resources'

/**
 * Per-conversation MCP config: the session's own `disabledServers` list (seeded
 * from the project when the session is created, then overridden per conversation).
 */
export function useSessionMcpOverrides(sessionId?: string, workdir?: string) {
  const { data: overrides } = useResourceWhen(Boolean(sessionId), sessionMcpOverridesResource, sessionId ?? '')
  const { data: servers } = useResourceWhen(Boolean(workdir), projectMcpServersResource, workdir ?? '')
  const disabled = new Set(overrides?.disabledServers ?? [])

  const isServerDisabled = (server: McpServerInfo) => disabled.has(server.name)

  const setServerDisabled = async (server: McpServerInfo, value: boolean) => {
    if (!sessionId) return
    const next = new Set(disabled)
    if (value) next.add(server.name)
    else next.delete(server.name)
    await setSessionMcpDisabledServers(sessionId, Array.from(next))
  }

  return { servers: servers ?? [], isServerDisabled, setServerDisabled }
}
