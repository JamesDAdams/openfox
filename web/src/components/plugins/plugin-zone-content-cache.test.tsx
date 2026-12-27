// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { PluginZone, usePrewarmZoneContent, clearContentSourceCache } from './PluginZone'
import type { PluginUiContributions, PluginUiOverride } from '@shared/plugin.js'

const contributionsRef: { current: PluginUiContributions } = {
  current: { actions: [], badges: [], panels: [], sections: [], settingsTabs: [], components: [], overrides: [] },
}

vi.mock('../../hooks/usePlugins', () => ({
  usePlugins: () => ({
    plugins: [],
    contributions: contributionsRef.current,
    loading: false,
    error: undefined,
    refresh: vi.fn(),
  }),
}))

const invokePluginRpc = vi.fn()
vi.mock('../../lib/plugin-actions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/plugin-actions')>()
  return {
    ...actual,
    invokePluginRpc: (...a: unknown[]) => invokePluginRpc(...a),
  }
})

const gitOverride = (): PluginUiOverride => ({
  id: 'git-override',
  pluginId: 'multi',
  zone: 'session.sidebar.git',
  mode: 'replace',
  replacement: { type: 'text', text: { en: 'Native fallback', fr: 'Fallback natif' } },
  contentSource: { kind: 'rpc', method: 'getGitSidebarUi', refreshMs: 0 },
})

describe('PluginZone contentSource cache', () => {
  beforeEach(() => {
    clearContentSourceCache()
    invokePluginRpc.mockReset()
    contributionsRef.current = { ...contributionsRef.current, overrides: [gitOverride()] }
  })

  it('renders cached plugin content synchronously on remount without waiting for the RPC', async () => {
    invokePluginRpc.mockResolvedValue({
      content: { type: 'text', text: { en: 'Backend cards', fr: 'Cartes backend' } },
    })
    const context = { workdir: '/project/ws', sessionId: 's1', projectId: 'p1' }
    const first = render(<PluginZone id="session.sidebar.git" context={context} />)
    await waitFor(() => expect(screen.getByText('Backend cards')).toBeDefined())
    first.unmount()

    invokePluginRpc.mockImplementation(() => new Promise(() => {}))
    const second = render(<PluginZone id="session.sidebar.git" context={context} />)
    expect(screen.getByText('Backend cards')).toBeDefined()
    second.unmount()
  })

  it('does not leak previous workdir content when the key has no cache entry', async () => {
    invokePluginRpc.mockResolvedValue({
      content: { type: 'text', text: { en: 'Old workdir cards', fr: 'Anciennes cartes' } },
    })
    const first = render(<PluginZone id="session.sidebar.git" context={{ workdir: '/old', sessionId: 's1' }} />)
    await waitFor(() => expect(screen.getByText('Old workdir cards')).toBeDefined())
    first.unmount()

    invokePluginRpc.mockImplementation(() => new Promise(() => {}))
    render(<PluginZone id="session.sidebar.git" context={{ workdir: '/new', sessionId: 's1' }} />)
    expect(screen.queryByText('Old workdir cards')).toBeNull()
    expect(screen.getByText('Native fallback')).toBeDefined()
  })

  it('prewarms zone RPCs before mount and renders on first paint', async () => {
    let resolveRpc: ((value: unknown) => void) | undefined
    invokePluginRpc.mockImplementation(
      () =>
        new Promise<unknown>((resolve) => {
          resolveRpc = resolve
        }),
    )

    function Harness() {
      const [contribs, setContribs] = useState<PluginUiContributions>(contributionsRef.current)
      useEffect(() => setContribs(contributionsRef.current), [])
      usePrewarmZoneContent(['session.sidebar.git'], { workdir: '/project/ws', sessionId: 's1' }, contribs)
      return null
    }

    const prewarm = render(<Harness />)
    await waitFor(() => expect(invokePluginRpc).toHaveBeenCalled())
    resolveRpc?.({ content: { type: 'text', text: { en: 'Prewarmed cards', fr: 'Cartes préchauffées' } } })
    await waitFor(() => expect(invokePluginRpc).toHaveBeenCalledTimes(1))
    prewarm.unmount()

    // Hover/mount happens after the RPC resolved: first paint comes from cache.
    invokePluginRpc.mockImplementation(() => new Promise(() => {}))
    render(<PluginZone id="session.sidebar.git" context={{ workdir: '/project/ws', sessionId: 's1' }} />)
    expect(screen.getByText('Prewarmed cards')).toBeDefined()
  })

  it('keeps the last good content when a refresh RPC fails', async () => {
    invokePluginRpc
      .mockResolvedValueOnce({ content: { type: 'text', text: { en: 'First', fr: 'Premier' } } })
      .mockRejectedValue(new Error('boom'))
    clearContentSourceCache()
    contributionsRef.current = {
      ...contributionsRef.current,
      overrides: [{ ...gitOverride(), contentSource: { kind: 'rpc', method: 'getGitSidebarUi', refreshMs: 25 } }],
    }

    render(<PluginZone id="session.sidebar.git" context={{ workdir: '/ws', sessionId: 's1' }} />)
    await waitFor(() => expect(screen.getByText('First')).toBeDefined())
    await waitFor(() => expect(invokePluginRpc.mock.calls.length).toBeGreaterThanOrEqual(2))
    expect(screen.getByText('First')).toBeDefined()
    cleanup()
  })
})
