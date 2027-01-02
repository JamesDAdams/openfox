import { useCallback } from 'react'
import { useResource } from './useResource'
import { pluginListResource, providerPresetsResource } from '../lib/resources'
import type { PluginUiContributions } from '@shared/plugin.js'

const EMPTY_UI_CONTRIBUTIONS: PluginUiContributions = {
  actions: [],
  badges: [],
  panels: [],
  sections: [],
  settingsTabs: [],
  components: [],
  overrides: [],
  dangerLevels: [],
}

export function usePlugins() {
  const { data, loading, error, refresh: refreshPlugins } = useResource(pluginListResource)
  const refresh = useCallback(async () => {
    providerPresetsResource.invalidate()
    return refreshPlugins()
  }, [refreshPlugins])
  return {
    plugins: data?.plugins ?? [],
    contributions: data?.contributions ?? EMPTY_UI_CONTRIBUTIONS,
    loading,
    error,
    refresh,
  }
}
