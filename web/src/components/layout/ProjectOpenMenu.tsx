import {
  FolderIcon,
  TerminalIcon,
  AppWindowIcon,
  ChevronDownIcon,
  VsCodeIcon,
  XcodeIcon,
  AndroidStudioIcon,
  IntelliJIcon,
} from '../shared/icons'
import { DropdownMenu, type DropdownMenuItem } from '../shared/DropdownMenu'
import { useResource } from '../../hooks/useResource'
import { useT } from '../../hooks/useT'
import { openTargetsResource, openProjectIn } from '../../lib/resources'
import { authFetch } from '../../lib/api'
import type { OpenTargetId } from '@shared/open-targets.js'

interface ProjectOpenMenuProps {
  projectId: string
  /** Compact button sizing for split-view pane headers. */
  compact?: boolean
}

function iconFor(targetId: OpenTargetId) {
  if (targetId === 'folder') return <FolderIcon className="w-4 h-4" />
  if (targetId === 'terminal') return <TerminalIcon className="w-4 h-4" />
  if (targetId === 'vscode') return <VsCodeIcon className="w-4 h-4" />
  if (targetId === 'xcode') return <XcodeIcon className="w-4 h-4" />
  if (targetId === 'android-studio') return <AndroidStudioIcon className="w-4 h-4" />
  if (targetId === 'intellij') return <IntelliJIcon className="w-4 h-4" />
  return <AppWindowIcon className="w-4 h-4" />
}

export function ProjectOpenMenu({ projectId, compact = false }: ProjectOpenMenuProps) {
  const t = useT()
  const { data } = useResource(openTargetsResource, projectId)
  const targets = (data?.targets ?? []).filter((target) => target.available)

  const items: DropdownMenuItem[] =
    targets.length > 0
      ? targets.map((target) => ({
          label: target.label,
          icon: iconFor(target.id),
          onClick: () => {
            void openProjectIn(projectId, target.id).catch(() => {})
          },
        }))
      : [
          {
            label: t({ en: 'Open folder', fr: 'Ouvrir le dossier' }),
            icon: <FolderIcon className="w-4 h-4" />,
            onClick: () => {
              void authFetch(`/api/projects/${projectId}/open-folder`).catch(() => {})
            },
          },
        ]

  return (
    <DropdownMenu
      items={items}
      align="right"
      minWidth="180px"
      trigger={
        <button
          type="button"
          className={`${compact ? 'p-1' : 'p-2.5'} rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary transition-colors flex items-center gap-0.5 shrink-0`}
          title={t({ en: 'Open project folder', fr: 'Ouvrir le dossier du projet' })}
          aria-label={t({ en: 'Open project folder', fr: 'Ouvrir le dossier du projet' })}
        >
          <FolderIcon className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
          <ChevronDownIcon className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-text-muted`} />
        </button>
      }
    />
  )
}
