/**
 * Command System Types
 */

import type { CommandParameter } from '../../shared/types.js'

export interface CommandMetadata {
  id: string
  name: string
  agentMode?: string
  /** Optional parameter metadata (including suggested autocomplete options). */
  parameters?: CommandParameter[]
  /** Set when the command is contributed by a plugin (its package name). */
  pluginId?: string
}

export interface CommandDefinition {
  metadata: CommandMetadata
  prompt: string
}
