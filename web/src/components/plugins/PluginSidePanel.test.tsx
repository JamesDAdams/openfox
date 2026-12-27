// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, fireEvent } from '@testing-library/react'
import { PluginSidePanel, computeSidePanelWidth } from './PluginSidePanel'
import { usePluginUiStore } from '../../stores/pluginUi'
import { write } from '../../lib/resourceCache'
import { pluginListResource } from '../../lib/resources'
import { handlePluginMessage } from '../../lib/plugin-ws'
import type { PluginUiContributions } from '@shared/plugin.js'

vi.mock('../../lib/api', () => ({
  getSessionToken: () => 'test-token',
  authFetch: vi.fn().mockResolvedValue({ ok: true, json: async () => ({ result: {} }) }),
}))

const baseContributions: PluginUiContributions = {
  actions: [],
  badges: [],
  panels: [
    {
      id: 'viewer',
      pluginId: 'demo-plugin',
      title: { en: 'Live Viewer', fr: 'Visionneuse' },
      placement: 'side',
      kind: 'iframe',
      url: 'http://127.0.0.1:45678/a/demo',
      allowDirectLoopback: true,
      sandbox: ['allow-scripts', 'allow-forms', 'allow-same-origin'],
      width: { initial: 600, min: 360, max: 1200 },
    },
  ],
  sections: [],
  components: [],
  overrides: [],
  settingsTabs: [],
}

function seedPlugins() {
  write(pluginListResource.keyOf(), { plugins: [], contributions: baseContributions })
}

describe('PluginSidePanel', () => {
  afterEach(() => {
    usePluginUiStore.setState({ values: {}, activePanel: null, sidePanels: {} })
  })

  it('opens and updates via plugin.ui_panel scoped to sessionId', () => {
    seedPlugins()
    render(<PluginSidePanel sessionId="sess-1" workdir="/tmp/p" projectId="p1" />)
    expect(screen.queryByTestId('plugin-side-panel')).toBeNull()

    act(() => {
      handlePluginMessage({
        type: 'plugin.ui_panel',
        sessionId: 'sess-1',
        payload: {
          pluginId: 'demo-plugin',
          panelId: 'viewer',
          action: 'open',
          sessionId: 'sess-1',
          state: { title: 'Deck #1', url: 'http://127.0.0.1:45678/a/deck-1' },
        },
      })
    })

    expect(screen.getByTestId('plugin-side-panel')).toBeDefined()
    expect(screen.getByText('Deck #1')).toBeDefined()
    const iframe = document.querySelector('iframe') as HTMLIFrameElement
    expect(iframe).toBeDefined()
    expect(iframe.src).toBe('http://127.0.0.1:45678/a/deck-1')
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-forms allow-same-origin')

    // Different session does not show sess-1's panel
    const other = render(<PluginSidePanel sessionId="sess-2" />)
    expect(other.queryAllByTestId('plugin-side-panel')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /Close panel|Fermer le panneau/i }))
    expect(usePluginUiStore.getState().getSidePanel('sess-1')).toBeNull()
  })

  it('toggles fullscreen mode', () => {
    seedPlugins()
    render(<PluginSidePanel sessionId="sess-1" />)
    act(() => {
      usePluginUiStore.getState().openSidePanel('demo-plugin', 'viewer', { sessionId: 'sess-1' })
    })

    fireEvent.click(screen.getByRole('button', { name: /Fullscreen|Plein écran/i }))
    expect(screen.getByTestId('plugin-side-panel-fullscreen')).toBeDefined()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('plugin-side-panel-fullscreen')).toBeNull()
    expect(screen.getByTestId('plugin-side-panel')).toBeDefined()
  })
})

describe('computeSidePanelWidth', () => {
  it('uses initialRatio against available row width on widescreen', () => {
    expect(computeSidePanelWidth({ initial: 960, initialRatio: 0.72, min: 380, max: 2000 }, 1512)).toEqual({
      initial: 1089,
      min: 380,
      max: 1192,
    })
  })

  it('clamps initialRatio to preserve minimum chat width on narrower rows', () => {
    expect(computeSidePanelWidth({ initial: 960, initialRatio: 0.72, min: 380, max: 2000 }, 1000)).toEqual({
      initial: 680,
      min: 380,
      max: 680,
    })
  })

  it('clamps to min on very narrow rows', () => {
    expect(computeSidePanelWidth({ initial: 960, initialRatio: 0.72, min: 380, max: 2000 }, 640)).toEqual({
      initial: 380,
      min: 380,
      max: 380,
    })
  })

  it('falls back to initial when initialRatio is omitted or row width is unavailable', () => {
    expect(computeSidePanelWidth({ initial: 600, min: 360, max: 1200 }, 1400)).toEqual({
      initial: 600,
      min: 360,
      max: 1080,
    })
    expect(computeSidePanelWidth({ initial: 960, initialRatio: 0.72, min: 380, max: 2000 }, 0)).toEqual({
      initial: 960,
      min: 380,
      max: 2000,
    })
  })
})
