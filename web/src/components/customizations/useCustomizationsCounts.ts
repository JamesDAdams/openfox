import { usePlugins } from '../../hooks/usePlugins'
import { useResource, useResourceWhen } from '../../hooks/useResource'
import {
  agentToolsResource,
  agentsResource,
  commandsResource,
  instructionsResource,
  pluginRegistryResource,
  projectMcpServersResource,
  scriptsResource,
  skillsResource,
  workflowsResource,
} from '../../lib/resources'

/** Sidebar pages: the fixed ones, plus `plugin:<pluginId>:<tabId>` for project plugin tabs. */
export type CustomizationsPage =
  | 'browse'
  | 'plugins'
  | 'canvases'
  | 'mcp'
  | 'mcpSession'
  | 'skills'
  | 'instructions'
  | 'agents'
  | 'hooks'
  | 'commands'
  | 'workflows'
  | 'scripts'
  | 'tools'
  | 'apm'
  | 'workspace'
  | 'dangerLevel'
  | `plugin:${string}:${string}`

export type CustomizationsCounts = Record<string, number | undefined>

/** Per-page counts shown in the customizations sidebar and hover panel. */
export function useCustomizationsCounts(workdir?: string, enabled = true): CustomizationsCounts {
  const { plugins } = usePlugins()
  const { data: mcpServers } = useResourceWhen(enabled, projectMcpServersResource, workdir ?? '')
  const { data: skillsData } = useResourceWhen(enabled, skillsResource, workdir)
  const { data: instructions } = useResourceWhen(enabled, instructionsResource, workdir)
  const { data: agentsData } = useResourceWhen(enabled, agentsResource, workdir)
  const { data: toolsData } = useResourceWhen(enabled, agentToolsResource, workdir)
  const { data: commandsData } = useResourceWhen(enabled, commandsResource, workdir)
  const { data: workflowsData } = useResourceWhen(enabled, workflowsResource, workdir)
  const { data: scriptsData } = useResourceWhen(enabled, scriptsResource, workdir)
  const { data: registry } = useResource(pluginRegistryResource)

  const pluginSkillCount = (skillsData?.items ?? []).filter((skill) => skill.source === 'plugin').length
  const skillCount =
    (skillsData?.projectItems.length ?? 0) +
    (skillsData?.userItems.length ?? 0) +
    (skillsData?.defaults.length ?? 0) +
    pluginSkillCount
  const agentCount =
    (agentsData?.projectItems.length ?? 0) + (agentsData?.userItems.length ?? 0) + (agentsData?.defaults.length ?? 0)

  return {
    browse: registry?.plugins?.length ?? 0,
    plugins: plugins.length,
    canvases: undefined,
    mcp: (mcpServers ?? []).length,
    mcpSession: (mcpServers ?? []).length,
    skills: skillCount,
    instructions: instructions?.length ?? 0,
    agents: agentCount,
    hooks: undefined,
    commands: (commandsData?.projectItems.length ?? 0) + (commandsData?.userItems.length ?? 0),
    workflows: (workflowsData?.projectItems.length ?? 0) + (workflowsData?.userItems.length ?? 0),
    scripts: (scriptsData?.projectItems.length ?? 0) + (scriptsData?.userItems.length ?? 0),
    tools: toolsData?.length ?? 0,
  }
}
