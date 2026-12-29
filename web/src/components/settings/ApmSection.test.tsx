// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockFetchApmStatus = vi.fn()
const mockAuthFetch = vi.fn()

vi.mock('../../lib/api', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}))

vi.mock('../../lib/resources', async () => {
  const actual = await vi.importActual<typeof import('../../lib/resources')>('../../lib/resources')
  return {
    ...actual,
    apmStatusResource: {
      ...actual.apmStatusResource,
      keyOf: () => 'apm:status:test',
      fetch: () => mockFetchApmStatus(),
    },
  }
})

vi.mock('../../hooks/useResource', () => ({
  useResource: () => ({
    data: mockStatus,
    loading: false,
    error: null,
    refresh: vi.fn(),
  }),
}))

vi.mock('../../hooks/useSetting', () => ({
  useSetting: () => ({ value: '', loading: false }),
}))

let mockStatus: Record<string, unknown>

import { ApmSection } from './ApmSection'

const baseStatus = {
  available: true,
  cliVersion: '0.34.0',
  scope: 'project' as const,
  workdir: '/repo',
  manifestPath: '/repo/apm.yml',
  lockfilePath: '/repo/apm.lock.yaml',
  autoUpdate: false,
  checkIntervalMs: 3_600_000,
  dependencies: [
    {
      ref: 'acme/skills#v1.0.0',
      repoUrl: 'acme/skills',
      name: 'skills',
      version: '1.0.0',
      skills: ['review'],
      agents: ['auditor'],
      mcpServers: ['docs'],
      deployedFiles: [],
      status: 'outdated',
      updateAvailable: true,
      latestRef: 'v1.1.0',
    },
  ],
  skills: ['review'],
  agents: ['auditor'],
  mcpServers: [{ name: 'docs', transport: 'http' }],
  outdatedCount: 1,
}

beforeEach(() => {
  mockStatus = { ...baseStatus }
  mockFetchApmStatus.mockReset()
  mockAuthFetch.mockReset()
})

afterEach(cleanup)

describe('ApmSection', () => {
  it('renders repository input, installed package details and action buttons', () => {
    render(<ApmSection scope="project" workdir="/repo" />)

    expect(screen.getByPlaceholderText(/Git repo URL/)).toBeTruthy()
    expect(screen.getByText('Acme'.length ? 'skills' : '')).toBeTruthy()
    expect(screen.getByText(/review/)).toBeTruthy()
    expect(screen.getByText(/auditor/)).toBeTruthy()
    expect(screen.getByText(/docs/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Check for updates' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Update all' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add repository' })).toBeTruthy()
    expect(screen.getByText(/Update available/)).toBeTruthy()
  })

  it('submits a git repo install request', async () => {
    mockAuthFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, status: mockStatus }),
    })
    const user = userEvent.setup()
    render(<ApmSection scope="project" workdir="/repo" />)

    await user.type(screen.getByPlaceholderText(/Git repo URL/), 'acme/skills#v1.0.0')
    await user.click(screen.getByRole('button', { name: 'Add repository' }))

    expect(mockAuthFetch).toHaveBeenCalledWith(
      '/api/apm/install',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ scope: 'project', repoRef: 'acme/skills#v1.0.0', workdir: '/repo' }),
      }),
    )
  })

  it('calls check-updates and update endpoints', async () => {
    mockAuthFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, status: mockStatus }),
    })
    const user = userEvent.setup()
    render(<ApmSection scope="project" workdir="/repo" />)

    await user.click(screen.getByRole('button', { name: 'Check for updates' }))
    expect(mockAuthFetch).toHaveBeenCalledWith('/api/apm/check-updates', expect.objectContaining({ method: 'POST' }))

    await user.click(screen.getByRole('button', { name: 'Update all' }))
    expect(mockAuthFetch).toHaveBeenCalledWith('/api/apm/update', expect.objectContaining({ method: 'POST' }))
  })

  it('toggles hourly auto-update', async () => {
    mockAuthFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, status: { ...mockStatus, autoUpdate: true } }),
    })
    const user = userEvent.setup()
    render(<ApmSection scope="global" />)

    await user.click(screen.getAllByRole('switch')[0]!)
    expect(mockAuthFetch).toHaveBeenCalledWith(
      '/api/apm/auto-update',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ scope: 'global', enabled: true }),
      }),
    )
  })

  it('shows the install hint when the apm CLI is missing', () => {
    mockStatus = { ...baseStatus, available: false, cliVersion: undefined }
    render(<ApmSection scope="global" />)
    expect(screen.getByText(/CLI \("apm"\) was not found/)).toBeTruthy()
  })

  it('lists each package conflicts inside its own card and lets the user keep the APM item', async () => {
    mockAuthFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, status: mockStatus }),
    })
    const conflict = {
      kind: 'mcp',
      normalizedId: 'jira',
      apmId: 'jira',
      existingId: 'Jira',
      existingSource: 'config',
      resolution: 'existing',
    }
    mockStatus = {
      ...baseStatus,
      dependencies: [
        {
          ...baseStatus.dependencies[0]!,
          name: 'gtec-mobile-common',
          repoUrl: 'gtec/gtec-mobile/mobile-ai/common',
          conflicts: [conflict],
        },
        {
          ...baseStatus.dependencies[0]!,
          ref: 'acme/other#v1.0.0',
          repoUrl: 'acme/other',
          name: 'other',
          conflicts: [],
        },
      ],
    }
    const user = userEvent.setup()
    render(<ApmSection scope="project" workdir="/repo" />)

    expect(screen.getAllByText('ID conflicts')).toHaveLength(1)
    expect(screen.getByText('existing: Jira (config)')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Keep APM' }))

    expect(mockAuthFetch).toHaveBeenCalledWith(
      '/api/apm/resolution',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          scope: 'project',
          kind: 'mcp',
          id: 'jira',
          resolution: 'apm',
          workdir: '/repo',
        }),
      }),
    )
  })

  it('does not render the conflict section when a package has none', () => {
    render(<ApmSection scope="project" workdir="/repo" />)
    expect(screen.queryByText('ID conflicts')).toBeNull()
  })
})
