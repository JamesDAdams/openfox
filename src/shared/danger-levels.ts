import type { LocalizedString, PluginBadgeTone, PluginDangerLevelView } from './plugin.js'

export type WhitelistDangerLevelId = 'whitelist' | 'whitelist_only'

/** Plugin id used for the danger levels the core ships without any plugin. */
export const CORE_PLUGIN_ID = 'core'

export interface BuiltInDangerLevelView {
  id: WhitelistDangerLevelId
  label: LocalizedString
  description: LocalizedString
  badgeTone: PluginBadgeTone
}

export const DEFAULT_WHITELIST_REJECTION_MESSAGE =
  'Access to this document outside the project is denied. You do not have permission to access it. Stop attempting to consult or access it because it will be rejected every time.'

export const BUILT_IN_DANGER_LEVELS: BuiltInDangerLevelView[] = [
  {
    id: 'whitelist',
    label: { en: 'Whitelist', fr: 'Liste blanche' },
    description: {
      en: 'Allows access to whitelisted paths outside the project without confirmation. Other external paths prompt for confirmation.',
      fr: 'Autorise l’accès aux chemins en liste blanche hors projet sans confirmation. Les autres chemins externes demandent confirmation.',
    },
    badgeTone: 'info',
  },
  {
    id: 'whitelist_only',
    label: { en: 'Whitelist Only', fr: 'Liste blanche uniquement' },
    description: {
      en: 'Only allows access to project files and configured whitelisted paths outside the project. Other external access is automatically rejected.',
      fr: 'Autorise uniquement l’accès aux fichiers du projet et aux chemins en liste blanche configurés. Tout autre accès externe est automatiquement refusé.',
    },
    badgeTone: 'info',
  },
]

/** The built-in danger levels in the shape the UI consumes, owned by the core. */
export function builtInDangerLevelViews(): PluginDangerLevelView[] {
  return BUILT_IN_DANGER_LEVELS.map((level) => ({
    id: level.id,
    pluginId: CORE_PLUGIN_ID,
    label: level.label,
    description: level.description,
    badgeTone: level.badgeTone,
  }))
}

export function isWhitelistDangerLevel(id: string | null | undefined): id is WhitelistDangerLevelId {
  return id === 'whitelist' || id === 'whitelist_only'
}

export const WHITELIST_SETTING_KEYS = {
  paths: 'whitelist.paths',
  rejectionMessage: 'whitelist.rejectionMessage',
} as const

/** Settings key of a whitelist value, scoped globally or per project. */
export function whitelistSettingKey(key: string, projectId?: string): string {
  return projectId ? `${key}.project.${projectId}` : `${key}.global`
}
