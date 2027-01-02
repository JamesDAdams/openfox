import { create } from 'zustand'

const GLOBAL_SIDE_PANEL_KEY = '__global__'

function stateKey(pluginId: string, panelId: string | undefined, key: string, sessionId?: string): string {
  const scope = sessionId ? `@${sessionId}` : ''
  return `${pluginId}:${panelId ?? ''}${scope}:${key}`
}

function sidePanelKey(sessionId?: string): string {
  return sessionId || GLOBAL_SIDE_PANEL_KEY
}

function buildPanel(
  pluginId: string,
  panelId: string,
  context: PluginPanelContext | undefined,
  options: { skipInitPanel?: boolean; params?: Record<string, unknown> } | undefined,
): ActivePluginPanel {
  return {
    pluginId,
    panelId,
    ...(context && Object.keys(context).length > 0 ? { context } : {}),
    ...(options?.params ? { params: options.params } : {}),
    ...(options?.skipInitPanel ? { skipInitPanel: true } : {}),
  }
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
   * Params of the action that opened the panel (e.g. `{ name: 'backend' }`).
   * Forwarded back to the panel's refresh RPC so a live panel can recompute
   * its content for the same target it was opened on.
   */
  params?: Record<string, unknown>
  /**
   * Set when the panel was opened by an RPC action that already supplied the
   * panel `content`. The host then skips the on-open `initPanel` refresh so it
   * cannot clobber the freshly computed content.
   */
  skipInitPanel?: boolean
}

interface PluginUiStore {
  values: Record<string, unknown>
  revisions: Record<string, number>
  activePanel: ActivePluginPanel | null
  sidePanels: Record<string, ActivePluginPanel>
  setState: (pluginId: string, panelId: string | undefined, key: string, value: unknown, sessionId?: string) => void
  read: (pluginId: string, panelId: string | undefined, key: string, sessionId?: string) => unknown
  clearPanel: (pluginId: string, panelId: string, sessionId?: string) => void
  openPanel: (
    pluginId: string,
    panelId: string,
    context?: PluginPanelContext,
    options?: { skipInitPanel?: boolean; params?: Record<string, unknown> },
  ) => void
  closePanel: () => void
  openSidePanel: (
    pluginId: string,
    panelId: string,
    context?: PluginPanelContext,
    options?: { skipInitPanel?: boolean; params?: Record<string, unknown> },
  ) => void
  closeSidePanel: (sessionId?: string) => void
  getSidePanel: (sessionId?: string) => ActivePluginPanel | null
}

export const usePluginUiStore = create<PluginUiStore>((set, get) => ({
  values: {},
  revisions: {},
  activePanel: null,
  sidePanels: {},
  setState: (pluginId, panelId, key, value, sessionId) =>
    set((state) => ({
      values: { ...state.values, [stateKey(pluginId, panelId, key, sessionId)]: value },
      revisions: { ...state.revisions, [pluginId]: (state.revisions[pluginId] ?? 0) + 1 },
    })),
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
    set({ activePanel: buildPanel(pluginId, panelId, context, options) }),
  closePanel: () => set({ activePanel: null }),
  openSidePanel: (pluginId, panelId, context, options) =>
    set((state) => {
      const key = sidePanelKey(context?.sessionId)
      return {
        sidePanels: {
          ...state.sidePanels,
          [key]: buildPanel(pluginId, panelId, context, options),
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
