import { create } from 'zustand'

const GLOBAL_SIDE_PANEL_KEY = '__global__'

function stateKey(pluginId: string, panelId: string | undefined, key: string, sessionId?: string): string {
  const scope = sessionId ? `@${sessionId}` : ''
  return `${pluginId}:${panelId ?? ''}${scope}:${key}`
}

function sidePanelKey(sessionId?: string): string {
  return sessionId || GLOBAL_SIDE_PANEL_KEY
}

export interface PluginPanelContext {
  sessionId?: string
  workdir?: string
  projectId?: string
}

export interface ActivePluginPanel {
  pluginId: string
  panelId: string
  context?: PluginPanelContext
  /**
   * Set when the panel was opened by an RPC action that already supplied the
   * panel `content`. The host then skips the on-open `initPanel` refresh so it
   * cannot clobber the freshly computed content.
   */
  skipInitPanel?: boolean
}

interface PluginUiStore {
  values: Record<string, unknown>
  activePanel: ActivePluginPanel | null
  sidePanels: Record<string, ActivePluginPanel>
  setState: (pluginId: string, panelId: string | undefined, key: string, value: unknown, sessionId?: string) => void
  read: (pluginId: string, panelId: string | undefined, key: string, sessionId?: string) => unknown
  clearPanel: (pluginId: string, panelId: string, sessionId?: string) => void
  openPanel: (
    pluginId: string,
    panelId: string,
    context?: PluginPanelContext,
    options?: { skipInitPanel?: boolean },
  ) => void
  closePanel: () => void
  openSidePanel: (
    pluginId: string,
    panelId: string,
    context?: PluginPanelContext,
    options?: { skipInitPanel?: boolean },
  ) => void
  closeSidePanel: (sessionId?: string) => void
  getSidePanel: (sessionId?: string) => ActivePluginPanel | null
}

export const usePluginUiStore = create<PluginUiStore>((set, get) => ({
  values: {},
  activePanel: null,
  sidePanels: {},
  setState: (pluginId, panelId, key, value, sessionId) =>
    set((state) => ({ values: { ...state.values, [stateKey(pluginId, panelId, key, sessionId)]: value } })),
  read: (pluginId, panelId, key, sessionId) => {
    const values = get().values
    if (sessionId) {
      const scoped = values[stateKey(pluginId, panelId, key, sessionId)]
      if (scoped !== undefined) return scoped
    }
    return values[stateKey(pluginId, panelId, key)]
  },
  clearPanel: (pluginId, panelId, sessionId) =>
    set((state) => {
      const prefix = `${pluginId}:${panelId}${sessionId ? `@${sessionId}` : ''}:`
      return {
        values: Object.fromEntries(Object.entries(state.values).filter(([key]) => !key.startsWith(prefix))),
      }
    }),
  openPanel: (pluginId, panelId, context, options) =>
    set({
      activePanel: {
        pluginId,
        panelId,
        ...(context && Object.keys(context).length > 0 ? { context } : {}),
        ...(options?.skipInitPanel ? { skipInitPanel: true } : {}),
      },
    }),
  closePanel: () => set({ activePanel: null }),
  openSidePanel: (pluginId, panelId, context, options) =>
    set((state) => {
      const key = sidePanelKey(context?.sessionId)
      return {
        sidePanels: {
          ...state.sidePanels,
          [key]: {
            pluginId,
            panelId,
            ...(context && Object.keys(context).length > 0 ? { context } : {}),
            ...(options?.skipInitPanel ? { skipInitPanel: true } : {}),
          },
        },
      }
    }),
  closeSidePanel: (sessionId) =>
    set((state) => {
      const key = sidePanelKey(sessionId)
      if (!(key in state.sidePanels)) return state
      const next = { ...state.sidePanels }
      delete next[key]
      return { sidePanels: next }
    }),
  getSidePanel: (sessionId) => {
    const panels = get().sidePanels
    if (sessionId && panels[sessionId]) return panels[sessionId]
    return panels[GLOBAL_SIDE_PANEL_KEY] ?? null
  },
}))
