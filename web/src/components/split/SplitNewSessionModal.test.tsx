// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { SplitNewSessionModal } from './SplitNewSessionModal'

const { createSessionMock, openPaneMock, resetPendingSessionCreateMock, createProjectMock, deleteProjectMock } =
  vi.hoisted(() => ({
    createSessionMock: vi.fn(),
    openPaneMock: vi.fn(async () => undefined),
    resetPendingSessionCreateMock: vi.fn(),
    createProjectMock: vi.fn(),
    deleteProjectMock: vi.fn(),
  }))

let projects: Array<Record<string, unknown>>

vi.mock('../../stores/session', () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      createSession: createSessionMock,
      openPane: openPaneMock,
      resetPendingSessionCreate: resetPendingSessionCreateMock,
    }),
}))

vi.mock('../../stores/project', () => ({
  useProjectStore: (selector: (state: unknown) => unknown) =>
    selector({ createProject: createProjectMock, deleteProject: deleteProjectMock }),
}))

vi.mock('../../hooks/useWorkdir', () => ({
  useWorkdir: () => '/home/dev',
}))

vi.mock('../shared/DirectoryBrowser', () => ({
  DirectoryBrowser: ({ onSelect }: { onSelect: (path: string) => void }) => (
    <button data-testid="pick-folder" onClick={() => onSelect('/home/dev/gamma')}>
      pick
    </button>
  ),
}))

vi.mock('../CreateProjectModal', () => ({
  CreateProjectModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div data-testid="create-project-modal" /> : null),
}))

vi.mock('../PermissionDeniedModal', () => ({
  PermissionDeniedModal: ({ path }: { path: string }) => <div data-testid="permission-denied">{path}</div>,
}))

vi.mock('../../hooks/useProjects', () => ({
  useProjects: () => ({ projects, refresh: vi.fn(), loading: false }),
}))

interface ProjectFixture {
  id: string
  name: string
  workdir?: string
  isStarred?: boolean
}

const makeProject = ({ id, name, workdir = `/home/dev/${id}`, isStarred = false }: ProjectFixture) => ({
  id,
  name,
  workdir,
  isStarred,
})

beforeEach(() => {
  vi.clearAllMocks()
  projects = []
  Element.prototype.scrollIntoView = vi.fn()
})

const renderModal = () => render(<SplitNewSessionModal isOpen onClose={() => {}} />)

const rows = () => Array.from(document.querySelectorAll<HTMLElement>('[data-project-row]'))

const rowNames = () => rows().map((el) => el.textContent ?? '')

describe('SplitNewSessionModal', () => {
  it('lists starred projects first, each group ordered a-z', () => {
    projects = [
      makeProject({ id: 'z', name: 'Zebra App' }),
      makeProject({ id: 'a', name: 'Alpha Repo', isStarred: true }),
      makeProject({ id: 'b', name: 'beta-tools', isStarred: true }),
      makeProject({ id: 'g', name: 'Gamma' }),
    ]
    renderModal()
    expect(rowNames()).toEqual([
      expect.stringContaining('Alpha Repo'),
      expect.stringContaining('beta-tools'),
      expect.stringContaining('Gamma'),
      expect.stringContaining('Zebra App'),
    ])
  })

  it('marks starred rows with a star icon and leaves others as folders', () => {
    projects = [makeProject({ id: 'a', name: 'Alpha Repo', isStarred: true }), makeProject({ id: 'b', name: 'Beta' })]
    renderModal()
    const [starredRow, plainRow] = rows()
    expect(starredRow!.hasAttribute('data-starred')).toBe(true)
    expect(plainRow!.hasAttribute('data-starred')).toBe(false)
  })

  it('filters projects by name, case-insensitively, as you type', () => {
    projects = [
      makeProject({ id: 'z', name: 'Zebra App' }),
      makeProject({ id: 'b', name: 'beta-tools' }),
      makeProject({ id: 'g', name: 'Gamma' }),
    ]
    renderModal()
    const input = screen.getByPlaceholderText('Search projects…')
    fireEvent.change(input, { target: { value: 'BE' } })
    expect(rowNames()).toEqual([expect.stringContaining('beta-tools')])
  })

  it('shows a muted no-match message when nothing matches', () => {
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    const input = screen.getByPlaceholderText('Search projects…')
    fireEvent.change(input, { target: { value: 'zzz' } })
    expect(screen.getByText('No projects match')).toBeDefined()
    expect(rows()).toHaveLength(0)
  })

  it('auto-focuses the search input when the modal opens', () => {
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    expect(document.activeElement).toBe(screen.getByPlaceholderText('Search projects…'))
  })

  it('selects the highlighted project on Enter after navigating with arrows', async () => {
    createSessionMock.mockResolvedValue({ id: 's1', projectId: 'b' })
    projects = [makeProject({ id: 'a', name: 'Alpha Repo' }), makeProject({ id: 'b', name: 'Beta Repo' })]
    renderModal()
    const input = screen.getByPlaceholderText('Search projects…')
    fireEvent.change(input, { target: { value: 'repo' } })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })

    await waitFor(() => expect(createSessionMock).toHaveBeenCalledWith('b'))
    await waitFor(() => expect(openPaneMock).toHaveBeenCalledWith('s1', { focus: true }))
    expect(resetPendingSessionCreateMock).toHaveBeenCalled()
  })

  it('does nothing on Enter when there are no matches', () => {
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    const input = screen.getByPlaceholderText('Search projects…')
    fireEvent.change(input, { target: { value: 'zzz' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(createSessionMock).not.toHaveBeenCalled()
  })

  it('clears the query on a first Escape and closes on a second one', () => {
    const onClose = vi.fn()
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    render(<SplitNewSessionModal isOpen onClose={onClose} />)
    const input = screen.getByPlaceholderText('Search projects…')
    fireEvent.change(input, { target: { value: 'gamma' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect((input as HTMLInputElement).value).toBe('')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('moves the highlight with hover so Enter follows the pointer', async () => {
    createSessionMock.mockResolvedValue({ id: 's1', projectId: 'b' })
    projects = [makeProject({ id: 'a', name: 'Alpha Repo' }), makeProject({ id: 'b', name: 'Beta Repo' })]
    renderModal()
    const input = screen.getByPlaceholderText('Search projects…')
    fireEvent.mouseEnter(rows()[1]!)
    fireEvent.keyDown(input, { key: 'Enter' })

    await waitFor(() => expect(createSessionMock).toHaveBeenCalledWith('b'))
  })

  it('selects the project on a plain click', async () => {
    createSessionMock.mockResolvedValue({ id: 's1', projectId: 'g' })
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    fireEvent.click(screen.getByText('Gamma'))

    await waitFor(() => expect(createSessionMock).toHaveBeenCalledWith('g'))
  })

  it('shows the empty state when there are no projects', () => {
    projects = []
    renderModal()
    expect(screen.getByText(/No projects yet/)).toBeDefined()
  })

  it('shows the keyboard hint in the footer when there are projects and hides it otherwise', () => {
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    const { unmount } = renderModal()
    expect(screen.getByText('↑ ↓ to navigate · Enter to select')).toBeDefined()
    unmount()

    projects = []
    renderModal()
    expect(screen.queryByText('↑ ↓ to navigate · Enter to select')).toBeNull()
  })

  it('adds a project from a picked folder without closing the modal', async () => {
    createProjectMock.mockResolvedValue({ id: 'p9', name: 'gamma' })
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    fireEvent.click(screen.getByTestId('new-session-add-existing'))
    fireEvent.click(screen.getByTestId('pick-folder'))

    await waitFor(() => expect(createProjectMock).toHaveBeenCalledWith('gamma', '/home/dev/gamma'))
    expect(screen.getByPlaceholderText('Search projects…')).toBeDefined()
    expect(createSessionMock).not.toHaveBeenCalled()
  })

  it('surfaces an error when adding a project from a folder fails', async () => {
    createProjectMock.mockResolvedValue(null)
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    fireEvent.click(screen.getByTestId('new-session-add-existing'))
    fireEvent.click(screen.getByTestId('pick-folder'))

    await waitFor(() => expect(screen.getByText(/Could not add the project/i)).toBeDefined())
    expect(screen.queryByTestId('pick-folder')).toBeNull()
  })

  it('opens the permission-denied modal on EACCES and closes the browser first', async () => {
    createProjectMock.mockResolvedValue({ error: { code: 'EACCES', path: '/home/dev/gamma' } })
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    fireEvent.click(screen.getByTestId('new-session-add-existing'))
    fireEvent.click(screen.getByTestId('pick-folder'))

    await waitFor(() => expect(screen.getByTestId('permission-denied')).toBeDefined())
    expect(screen.queryByTestId('pick-folder')).toBeNull()
  })

  it('opens the create-project modal from the footer', () => {
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    expect(screen.queryByTestId('create-project-modal')).toBeNull()
    fireEvent.click(screen.getByTestId('new-session-new-project'))
    expect(screen.getByTestId('create-project-modal')).toBeDefined()
  })

  it('does not reopen into a leftover nested dialog', () => {
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    const { rerender } = render(<SplitNewSessionModal isOpen onClose={() => {}} />)
    fireEvent.click(screen.getByTestId('new-session-new-project'))
    expect(screen.getByTestId('create-project-modal')).toBeDefined()

    rerender(<SplitNewSessionModal isOpen={false} onClose={() => {}} />)
    rerender(<SplitNewSessionModal isOpen onClose={() => {}} />)
    expect(screen.queryByTestId('create-project-modal')).toBeNull()
  })

  it('asks for confirmation before deleting a project', () => {
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    fireEvent.click(screen.getByTestId('delete-project-g'))
    expect(screen.getByText('Delete Project')).toBeDefined()
    expect(deleteProjectMock).not.toHaveBeenCalled()
  })

  it('deletes the project once confirmed and never starts a session', async () => {
    deleteProjectMock.mockResolvedValue(true)
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    fireEvent.click(screen.getByTestId('delete-project-g'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(deleteProjectMock).toHaveBeenCalledWith('g'))
    expect(createSessionMock).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByText('Delete Project')).toBeNull())
  })

  it('keeps the modal open and reports an error when the delete fails', async () => {
    deleteProjectMock.mockResolvedValue(false)
    projects = [makeProject({ id: 'g', name: 'Gamma' })]
    renderModal()
    fireEvent.click(screen.getByTestId('delete-project-g'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(screen.getByText('Could not delete the project.')).toBeDefined())
  })
})
