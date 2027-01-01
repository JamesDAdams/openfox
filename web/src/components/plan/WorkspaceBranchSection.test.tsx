// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { WorkspaceBranchSection } from './WorkspaceBranchSection'

const zoneMounts: Array<{ id: string; context: Record<string, unknown> }> = []

vi.mock('../plugins/PluginZone', () => ({
  PluginZone: ({ id, context }: { id: string; context: Record<string, unknown> }) => {
    zoneMounts.push({ id, context })
    return null
  },
}))
vi.mock('./DiffViewer', () => ({ DiffViewer: () => null }))
vi.mock('./WorkspaceModal', () => ({ WorkspaceModal: () => null }))
vi.mock('./BranchModal', () => ({ BranchModal: () => null }))
vi.mock('../shared/icons', () => ({ FolderIcon: () => null, BranchIcon: () => <span data-branch-icon /> }))
vi.mock('../../hooks/useT', () => ({ useT: () => (s: { en: string }) => s.en }))
vi.mock('../../hooks/useSetting', () => ({ useSetting: () => ({ value: undefined }) }))

afterEach(() => {
  zoneMounts.length = 0
  cleanup()
})

describe('WorkspaceBranchSection branch zone', () => {
  const props = {
    workspaceName: 'openfox',
    branch: 'master',
    workdir: '/ws/openfox',
    showEditorLink: true,
    sessionId: 's1',
    projectId: 'p1',
  }

  it('mounts both branch zones (row chip + pipeline) with the canonical per-repo context', () => {
    render(<WorkspaceBranchSection {...props} />)
    expect(zoneMounts.map((mount) => mount.id)).toEqual([
      'session.sidebar.git.branch.row',
      'session.sidebar.git.branch',
    ])
    for (const mount of zoneMounts) {
      expect(mount).toMatchObject({
        context: {
          workspaceName: 'openfox',
          repoName: 'openfox',
          branch: 'master',
          repoPath: '/ws/openfox',
          workdir: '/ws/openfox',
          sessionId: 's1',
          projectId: 'p1',
        },
      })
    }
  })

  it('puts the branch icon leftmost, then the chip zone, then the branch name', () => {
    const { container } = render(<WorkspaceBranchSection {...props} />)
    const row = container.querySelector('[data-branch-icon]')?.parentElement
    if (!row) throw new Error('expected the branch row')
    // icon first, then the (mocked) chip zone, then the branch name button last
    expect(row.children[0]?.hasAttribute('data-branch-icon')).toBe(true)
    expect(row.children[row.children.length - 1]?.tagName).toBe('BUTTON')
    expect(row.children[row.children.length - 1]?.textContent).toBe('master')
  })

  it('makes the branch name itself open the branch modal, with no Edit button/pencil left', () => {
    const onEditBranch = vi.fn()
    const { container, getByTitle } = render(<WorkspaceBranchSection {...props} onEditBranch={onEditBranch} />)
    getByTitle('Switch branch').click()
    expect(onEditBranch).toHaveBeenCalledTimes(1)
    // the workspace row keeps its Edit button; the branch row has neither Edit nor a pencil
    expect((container.textContent?.match(/Edit/g) ?? []).length).toBe(1)
    // only two buttons: the workspace Edit and the clickable branch name
    expect(container.querySelectorAll('button')).toHaveLength(2)
  })

  it('omits the zone when the caller opts out (header popover)', () => {
    render(<WorkspaceBranchSection {...props} showBranchZone={false} />)
    expect(zoneMounts).toHaveLength(0)
  })

  it('omits the zone for a detached/invalid branch', () => {
    render(<WorkspaceBranchSection {...props} branch={null} />)
    expect(zoneMounts).toHaveLength(0)
  })
})
