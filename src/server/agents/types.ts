/**
 * Agent System Types
 */

export interface AgentMetadata {
  id: string
  name: string
  description: string
  subagent: boolean
  allowedTools: string[]
  color?: string
  results?: string[]
  /**
   * Agent type. Omitted for the built-in chat agents; a plugin-contributed id
   * (see `registerAgentType`) marks an agent backed by that plugin's engine.
   */
  type?: string
  /** Values for the agent type's `configFields`, sent to the plugin transport. */
  config?: Record<string, string | number | boolean>
  /** Skill IDs whose instructions are injected at the start of every conversation with this agent. */
  autoSkills?: string[]
  /** Convenience flag: this agent file was deployed by APM (Agent Package Manager). */
  apm?: boolean
}

export interface AgentDefinition {
  metadata: AgentMetadata
  prompt: string
  /** File this definition was loaded from (used to tell APM files from user files). */
  sourcePath?: string
}
