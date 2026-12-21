// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockInstallApmRepo = vi.fn()
const mockProjects = vi.hoisted(() => ({
  list: [] as Array<{ id: string; name: string; workdir: string }>,
  loading: false,
}))

vi.mock('../lib/resources', async () => {
  const actual = await vi.importActual<typeof import('../lib/resources')>('../lib/resources')
  return {
    ...actual,
    installApmRepo: (...args: unknown[]) => mockInstallApmRepo(...args),
  }
})

vi.mock('../hooks/useProjects', () => ({
  useProjects: () => ({ projects: mockProjects.list, loading: mockProjects.loading, refresh: vi.fn() }),
}))

import { InstallApmModal } from './InstallApmModal'

beforeEach(() => {
  mockInstallApmRepo.mockReset()
  mockProjects.list = [
    { id: 'p1', name: 'Alpha', workdir: '/repos/alpha' },
    { id: 'p2', name: 'Beta', workdir: '/repos/beta' },
  ]
  mockProjects.loading = false
})

afterEach(cleanup)

describe('InstallApmModal', () => {
  it('shows package name, all projects and a global option', () => {
    render(<InstallApmModal link={{ repoRef: 'acme/skills#v1.0.0', name: 'Skills' }} onClose={vi.fn()} />)

    expect(screen.getByText('Skills')).toBeTruthy()
    expect(screen.getByText('acme/skills#v1.0.0')).toBeTruthy()
    expect(screen.getByText('Alpha')).toBeTruthy()
    expect(screen.getByText('/repos/alpha')).toBeTruthy()
    expect(screen.getByText('Beta')).toBeTruthy()
    expect(screen.getByText('Global (all projects)')).toBeTruthy()
  })

  it('installs into the clicked project and reports success', async () => {
    mockInstallApmRepo.mockResolvedValue({ ok: true })
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<InstallApmModal link={{ repoRef: 'acme/skills#v1.0.0' }} onClose={onClose} />)

    await user.click(screen.getByText('Alpha'))

    expect(mockInstallApmRepo).toHaveBeenCalledWith('project', 'acme/skills#v1.0.0', '/repos/alpha')
    expect(await screen.findByText('Installed in Alpha.')).toBeTruthy()
  })

  it('installs globally', async () => {
    mockInstallApmRepo.mockResolvedValue({ ok: true })
    const user = userEvent.setup()
    render(<InstallApmModal link={{ repoRef: 'acme/skills' }} onClose={vi.fn()} />)

    await user.click(screen.getByText('Global (all projects)'))

    expect(mockInstallApmRepo).toHaveBeenCalledWith('global', 'acme/skills')
    expect(await screen.findByText('Installed in Global.')).toBeTruthy()
  })

  it('displays the server error', async () => {
    mockInstallApmRepo.mockResolvedValue({ ok: false, error: 'APM CLI ("apm") not found.' })
    const user = userEvent.setup()
    render(<InstallApmModal link={{ repoRef: 'acme/skills' }} onClose={vi.fn()} />)

    await user.click(screen.getByText('Beta'))

    expect(await screen.findByText('APM CLI ("apm") not found.')).toBeTruthy()
  })

  it('shows an empty state when there are no projects', () => {
    mockProjects.list = []
    render(<InstallApmModal link={{ repoRef: 'acme/skills' }} onClose={vi.fn()} />)

    expect(screen.getByText('No projects found in OpenFox.')).toBeTruthy()
  })
})
