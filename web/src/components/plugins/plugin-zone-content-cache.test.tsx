// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { PluginZone, prewarmZoneContent, usePrewarmZoneContent, clearContentSourceCache } from './PluginZone'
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

  it('keys the cache per extra context value, so two repos do not share an entry', async () => {
    contributionsRef.current = {
      ...contributionsRef.current,
      components: [
        {
          id: 'branch-pipeline',
          pluginId: 'pipelines',
          zone: 'session.sidebar.git.branch',
          contentSource: { kind: 'rpc', method: 'getBranchPipelineUi' },
          component: { type: 'text', text: { en: '', fr: '' } },
        },
      ],
    }
    invokePluginRpc.mockImplementation(async (_plugin: string, _method: string, params: Record<string, unknown>) => ({
      content: { type: 'text', text: { en: `pipeline of ${String(params['repoPath'])}`, fr: '' } },
    }))

    const shared = { workdir: '/ws', sessionId: 's1', branch: 'main' }
    const first = render(
      <PluginZone
        id="session.sidebar.git.branch"
        context={{ ...shared, repoPath: '/ws/backend', repoName: 'backend' }}
      />,
    )
    await waitFor(() => expect(screen.getByText('pipeline of /ws/backend')).toBeDefined())
    first.unmount()

    // Same host context, different repo: must NOT reuse the backend entry.
    const second = render(
      <PluginZone
        id="session.sidebar.git.branch"
        context={{ ...shared, repoPath: '/ws/frontend', repoName: 'frontend' }}
      />,
    )
    await waitFor(() => expect(screen.getByText('pipeline of /ws/frontend')).toBeDefined())
    expect(invokePluginRpc).toHaveBeenCalledTimes(2)
    const paramSets = invokePluginRpc.mock.calls.map((call) => call[2])
    expect(paramSets).toEqual([
      expect.objectContaining({ repoPath: '/ws/backend', branch: 'main' }),
      expect.objectContaining({ repoPath: '/ws/frontend', branch: 'main' }),
    ])
    second.unmount()
  })

  it('forwards extra context values when prewarming ahead of mount', async () => {
    contributionsRef.current = {
      ...contributionsRef.current,
      components: [
        {
          id: 'branch-pipeline',
          pluginId: 'pipelines',
          zone: 'session.sidebar.git.branch',
          contentSource: { kind: 'rpc', method: 'getBranchPipelineUi' },
          component: { type: 'text', text: { en: '', fr: '' } },
        },
      ],
    }
    invokePluginRpc.mockImplementation(async (_plugin: string, _method: string, params: Record<string, unknown>) => ({
      content: { type: 'text', text: { en: `warm ${String(params['repoPath'])}`, fr: '' } },
    }))

    function Harness({ context }: { context: Record<string, unknown> }) {
      usePrewarmZoneContent(['session.sidebar.git.branch'], context, contributionsRef.current)
      return null
    }

    const prewarm = render(
      <Harness context={{ workdir: '/ws', sessionId: 's1', repoPath: '/ws/backend', branch: 'main' }} />,
    )
    await waitFor(() => expect(invokePluginRpc).toHaveBeenCalled())
    expect(invokePluginRpc.mock.calls[0]?.[2]).toMatchObject({ repoPath: '/ws/backend', branch: 'main' })
    prewarm.unmount()

    // First paint reads the prewarmed entry for this exact repo.
    invokePluginRpc.mockImplementation(() => new Promise(() => {}))
    render(
      <PluginZone
        id="session.sidebar.git.branch"
        context={{ workdir: '/ws', sessionId: 's1', repoPath: '/ws/backend', branch: 'main' }}
      />,
    )
    expect(screen.getByText('warm /ws/backend')).toBeDefined()
  })

  it('stops a nested pluginZone that re-enters a zone already being rendered', async () => {
    contributionsRef.current = {
      ...contributionsRef.current,
      components: [
        {
          id: 'self-nesting',
          pluginId: 'loop',
          zone: 'session.sidebar.git.branch',
          contentSource: { kind: 'rpc', method: 'getLoopUi' },
          component: { type: 'text', text: { en: '', fr: '' } },
        },
      ],
    }
    invokePluginRpc.mockResolvedValue({
      content: { type: 'pluginZone', zone: 'session.sidebar.git.branch', context: { repoPath: '/ws/a' } },
    })

    const { container } = render(
      <PluginZone id="session.sidebar.git.branch" context={{ workdir: '/ws', sessionId: 's1' }} />,
    )
    await waitFor(() => expect(invokePluginRpc).toHaveBeenCalled())
    // The nested zone is the same zone: it is not rendered again, so the RPC is
    // not called a second time and only the outer wrapper exists.
    expect(invokePluginRpc).toHaveBeenCalledTimes(1)
    expect(container.querySelectorAll('[data-plugin-zone]')).toHaveLength(1)
  })

  it('does not let a pluginZone node override the host context keys', async () => {
    contributionsRef.current = {
      ...contributionsRef.current,
      components: [
        {
          id: 'branch-pipeline',
          pluginId: 'pipelines',
          zone: 'session.sidebar.git.branch',
          contentSource: { kind: 'rpc', method: 'getBranchPipelineUi' },
          component: { type: 'text', text: { en: '', fr: '' } },
        },
      ],
    }
    invokePluginRpc.mockResolvedValue({ content: { type: 'text', text: { en: 'row', fr: 'row' } } })

    const { DeclarativeRenderer } = await import('./DeclarativeRenderer')
    render(
      <DeclarativeRenderer
        node={{
          type: 'pluginZone',
          zone: 'session.sidebar.git.branch',
          context: { sessionId: 'spoofed', workdir: '/spoofed', projectId: 'spoofed', repoPath: '/ws/app' },
        }}
        context={{ sessionId: 's1', workdir: '/ws', projectId: 'p1' }}
      />,
    )

    await waitFor(() => expect(invokePluginRpc).toHaveBeenCalled())
    expect(invokePluginRpc.mock.calls[0]?.[2]).toMatchObject({ workdir: '/ws', repoPath: '/ws/app' })
    expect(invokePluginRpc.mock.calls[0]?.[3]).toEqual({ sessionId: 's1', workdir: '/ws', projectId: 'p1' })
  })

  it('does not recursively prewarm nested pluginZones from an unmounted prewarm', async () => {
    contributionsRef.current = {
      ...contributionsRef.current,
      overrides: [gitOverride()],
      components: [
        {
          id: 'branch-pipeline',
          pluginId: 'pipelines',
          zone: 'session.sidebar.git.branch',
          contentSource: { kind: 'rpc', method: 'getBranchPipelineUi' },
          component: { type: 'text', text: { en: '', fr: '' } },
        },
      ],
    }
    invokePluginRpc.mockResolvedValue({
      content: {
        type: 'stack',
        direction: 'column',
        children: Array.from({ length: 10 }, (_, idx) => ({
          type: 'pluginZone',
          zone: 'session.sidebar.git.branch',
          context: { repoPath: `/ws/repo-${idx}` },
        })),
      },
    })

    prewarmZoneContent('session.sidebar.git', { workdir: '/ws', sessionId: 's1' }, contributionsRef.current)
    await waitFor(() => expect(invokePluginRpc).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(invokePluginRpc).toHaveBeenCalledTimes(1)
  })

  it('coalesces an in-flight prewarm with a mounting PluginZone', async () => {
    let resolveRpc: ((value: unknown) => void) | undefined
    invokePluginRpc.mockImplementation(
      () =>
        new Promise<unknown>((resolve) => {
          resolveRpc = resolve
        }),
    )

    const context = { workdir: '/ws', sessionId: 's1', projectId: 'p1' }
    prewarmZoneContent('session.sidebar.git', context, contributionsRef.current)
    render(<PluginZone id="session.sidebar.git" context={context} />)

    expect(invokePluginRpc).toHaveBeenCalledTimes(1)
    resolveRpc?.({ content: { type: 'text', text: { en: 'Coalesced cards', fr: 'Cartes fusionnées' } } })
    await waitFor(() => expect(screen.getByText('Coalesced cards')).toBeDefined())
  })

  it('skips overlapping refreshMs ticks while a contentSource RPC is still pending', async () => {
    let resolveFirst: ((value: unknown) => void) | undefined
    invokePluginRpc.mockImplementation(
      () =>
        new Promise<unknown>((resolve) => {
          resolveFirst = resolve
        }),
    )
    contributionsRef.current = {
      ...contributionsRef.current,
      overrides: [{ ...gitOverride(), contentSource: { kind: 'rpc', method: 'getGitSidebarUi', refreshMs: 20 } }],
    }

    render(<PluginZone id="session.sidebar.git" context={{ workdir: '/ws', sessionId: 's1' }} />)
    await new Promise((resolve) => setTimeout(resolve, 75))
    expect(invokePluginRpc).toHaveBeenCalledTimes(1)

    resolveFirst?.({ content: { type: 'text', text: { en: 'Done', fr: 'Fait' } } })
    await waitFor(() => expect(screen.getByText('Done')).toBeDefined())
    await waitFor(() => expect(invokePluginRpc.mock.calls.length).toBeGreaterThanOrEqual(2))
    cleanup()
  })
})
