// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DeclarativeNode, PluginSettingsTab } from '@shared/plugin.js'

const invokePluginRpc = vi.fn()

vi.mock('../../lib/plugin-actions', async () => {
  const actual = await vi.importActual<typeof import('../../lib/plugin-actions')>('../../lib/plugin-actions')
  return {
    ...actual,
    invokePluginRpc: (...args: unknown[]) => invokePluginRpc(...args),
  }
})

import { PluginSettingsTabContent } from './PluginSettingsTabContent'
import { usePluginUiStore } from '../../stores/pluginUi'

const actionNode: DeclarativeNode = {
  type: 'button',
  label: { en: 'Save to config', fr: 'Enregistrer' },
  onActivate: { kind: 'rpc', method: 'addSelectedReposToConfig', params: {} },
}

const tab: PluginSettingsTab = {
  id: 'multirepo-project',
  pluginId: 'openfox-multi-repo',
  scope: 'project',
  label: { en: 'Multi-Repo', fr: 'Multi-Dépôts' },
  content: [actionNode],
}

describe('PluginSettingsTabContent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    usePluginUiStore.setState({ values: {}, activePanel: null })
    invokePluginRpc.mockResolvedValue({})
  })

  it('passes the project workdir to action RPCs so the plugin resolves the same draft as initPanel', async () => {
    render(<PluginSettingsTabContent tab={tab} project={{ id: 'p1', workdir: '/repo' }} />)
    await screen.findByText('Save to config')

    await userEvent.click(screen.getByRole('button', { name: /Save to config/i }))

    expect(invokePluginRpc).toHaveBeenCalledWith(
      'openfox-multi-repo',
      'addSelectedReposToConfig',
      expect.any(Object),
      expect.objectContaining({ workdir: '/repo', projectId: 'p1' }),
    )
  })
})
