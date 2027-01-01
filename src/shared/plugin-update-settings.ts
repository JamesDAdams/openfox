export type PluginUpdateInterval = '1h' | '6h' | '24h' | 'startup'

export interface PluginUpdateSettings {
  pluginUpdateNotificationEnabled: boolean
  pluginUpdateCheckInterval: PluginUpdateInterval
  pluginAutoUpdateEnabled: boolean
}

export const PLUGIN_UPDATE_SETTINGS_DEFAULTS: PluginUpdateSettings = {
  pluginUpdateNotificationEnabled: true,
  pluginUpdateCheckInterval: '1h',
  pluginAutoUpdateEnabled: true,
}

const INTERVALS: readonly PluginUpdateInterval[] = ['1h', '6h', '24h', 'startup']

export function parsePluginUpdateSettings(raw: string | null): PluginUpdateSettings {
  let parsed: Partial<PluginUpdateSettings> = {}
  if (raw) {
    try {
      parsed = JSON.parse(raw) as Partial<PluginUpdateSettings>
    } catch {
      parsed = {}
    }
  }
  const interval = parsed.pluginUpdateCheckInterval
  return {
    pluginUpdateNotificationEnabled:
      parsed.pluginUpdateNotificationEnabled ?? PLUGIN_UPDATE_SETTINGS_DEFAULTS.pluginUpdateNotificationEnabled,
    pluginUpdateCheckInterval:
      interval && INTERVALS.includes(interval) ? interval : PLUGIN_UPDATE_SETTINGS_DEFAULTS.pluginUpdateCheckInterval,
    pluginAutoUpdateEnabled: parsed.pluginAutoUpdateEnabled ?? PLUGIN_UPDATE_SETTINGS_DEFAULTS.pluginAutoUpdateEnabled,
  }
}
