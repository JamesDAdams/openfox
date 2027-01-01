import { useState } from 'react'
import { FolderIcon, BranchIcon } from '../shared/icons'
import { useT } from '../../hooks/useT'
import { useSetting } from '../../hooks/useSetting'
import { SETTINGS_KEYS } from '../../lib/resources'
import { DiffViewer } from './DiffViewer'
import { WorkspaceModal } from './WorkspaceModal'
import { BranchModal } from './BranchModal'
import { buildWorkspaceUrl } from '../../lib/editor-link'
import { PluginZone } from '../plugins/PluginZone'

interface WorkspaceBranchSectionProps {
  workspaceName: string
  branch: string | null
  workdir: string | undefined
  showEditorLink: boolean
  sessionId: string
  projectId: string
  onEditWorkspace?: () => void
  onEditBranch?: () => void
  /**
   * Mount the per-repo plugin zones (`session.sidebar.git.branch.row` on the
   * branch row, `session.sidebar.git.branch` under it). Only the sidebar does;
   * the compact header popover omits them so a plugin widget is not duplicated
   * in a 320px popover.
   */
  showBranchZone?: boolean
}

export function WorkspaceBranchSection({
  workspaceName,
  branch,
  workdir,
  showEditorLink,
  sessionId,
  projectId,
  onEditWorkspace,
  onEditBranch,
  showBranchZone = true,
}: WorkspaceBranchSectionProps) {
  const t = useT()
  const vscodeRemotePrefix = useSetting(SETTINGS_KEYS.VSCODE_REMOTE_PREFIX).value
  const [showWorkspaceModal, setShowWorkspaceModal] = useState(false)
  const [showBranchModal, setShowBranchModal] = useState(false)

  if (branch === null) return null

  return (
    <>
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-sm">
          {showEditorLink && workdir ? (
            <a
              href={buildWorkspaceUrl(workdir, vscodeRemotePrefix)}
              className="flex items-center gap-2 min-w-0 flex-1 no-underline group"
              title={t({ en: 'Open workspace in VSCode', fr: 'Ouvrir l’espace de travail dans VSCode' })}
            >
              <FolderIcon className="w-4 h-4 text-text-muted flex-shrink-0" />
              <span className="truncate text-text-secondary group-hover:text-accent-primary transition-colors">
                {workspaceName}
              </span>
            </a>
          ) : (
            <>
              <FolderIcon className="w-4 h-4 text-text-muted flex-shrink-0" />
              <span className="truncate text-text-secondary">{workspaceName}</span>
            </>
          )}
          <button
            onClick={() => {
              if (onEditWorkspace) onEditWorkspace()
              else setShowWorkspaceModal(true)
            }}
            className="ml-auto px-2 py-0.5 text-xs rounded bg-bg-tertiary text-text-secondary hover:bg-bg-secondary transition-colors"
          >
            {t({ en: 'Edit', fr: 'Modifier' })}
          </button>
        </div>
        <div className="h-px bg-border" />
        <div className="flex items-center gap-2 text-sm min-w-0 overflow-x-auto scrollbar-hidden">
          <BranchIcon />
          {showBranchZone && (
            <PluginZone
              id="session.sidebar.git.branch.row"
              className="empty:hidden shrink-0 flex items-center"
              context={{
                workspaceName,
                repoName: workspaceName,
                branch,
                ...(workdir ? { workdir, repoPath: workdir } : {}),
                sessionId,
                projectId,
              }}
            />
          )}
          <button
            onClick={() => {
              if (onEditBranch) onEditBranch()
              else setShowBranchModal(true)
            }}
            title={t({ en: 'Switch branch', fr: 'Changer de branche' })}
            className="min-w-0 shrink-0"
          >
            <span className="text-text-secondary hover:text-accent-primary transition-colors truncate">{branch}</span>
          </button>
        </div>
        {showBranchZone && (
          <PluginZone
            id="session.sidebar.git.branch"
            className="empty:hidden"
            context={{
              workspaceName,
              repoName: workspaceName,
              branch,
              ...(workdir ? { workdir, repoPath: workdir } : {}),
              sessionId,
              projectId,
            }}
          />
        )}
      </div>

      <DiffViewer />

      {!onEditWorkspace && (
        <WorkspaceModal
          isOpen={showWorkspaceModal}
          onClose={() => setShowWorkspaceModal(false)}
          projectId={projectId}
          sessionId={sessionId}
          currentWorkspace={workspaceName}
          currentBranch={branch}
        />
      )}
      {!onEditBranch && (
        <BranchModal isOpen={showBranchModal} onClose={() => setShowBranchModal(false)} sessionId={sessionId} />
      )}
    </>
  )
}
