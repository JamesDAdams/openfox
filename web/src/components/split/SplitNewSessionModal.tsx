import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useProjects } from '../../hooks/useProjects'
import { useSessionStore } from '../../stores/session'
import { useProjectStore } from '../../stores/project'
import { Modal } from '../shared/Modal'
import { Button } from '../shared/Button'
import { Input } from '../shared/Input'
import { FolderIcon, SearchIcon, StarFilledIcon, PlusMdIcon, TrashIcon } from '../shared/icons'
import { truncateMiddle } from '../../lib/path'
import { handleModalNavigation } from '../../lib/modal-utils'
import { shouldAutofocus } from '../../lib/device'
import { ScrollArea } from '../shared/ScrollArea'
import { DirectoryBrowser } from '../shared/DirectoryBrowser'
import { CreateProjectModal } from '../CreateProjectModal'
import { DeleteProjectConfirmationModal } from '../DeleteProjectConfirmationModal'
import { PermissionDeniedModal } from '../PermissionDeniedModal'
import { useAddProjectFromFolder } from '../../hooks/useAddProjectFromFolder'
import { useWorkdir } from '../../hooks/useWorkdir'
import type { Project } from '@shared/types.js'
import { useT } from '../../hooks/useT'

interface SplitNewSessionModalProps {
  isOpen: boolean
  onClose: () => void
}

function compareByName(a: Project, b: Project): number {
  return a.name.toLowerCase().localeCompare(b.name.toLowerCase())
}

function sortProjects(projects: Project[]): Project[] {
  const starred = projects.filter((p) => p.isStarred).sort(compareByName)
  const unstarred = projects.filter((p) => !p.isStarred).sort(compareByName)
  return [...starred, ...unstarred]
}

function filterProjects(projects: Project[], query: string): Project[] {
  const q = query.trim().toLowerCase()
  if (!q) return projects
  return projects.filter((p) => p.name.toLowerCase().includes(q))
}

/** Project picker for creating a session straight into the split view. */
export function SplitNewSessionModal({ isOpen, onClose }: SplitNewSessionModalProps) {
  const t = useT()
  const { projects } = useProjects()
  const createSession = useSessionStore((state) => state.createSession)
  const openPane = useSessionStore((state) => state.openPane)
  const resetPendingSessionCreate = useSessionStore((state) => state.resetPendingSessionCreate)
  const addProjectFromFolder = useAddProjectFromFolder()
  const deleteProject = useProjectStore((state) => state.deleteProject)
  const baseWorkdir = useWorkdir()
  const [showBrowser, setShowBrowser] = useState(false)
  const [showCreateProject, setShowCreateProject] = useState(false)
  const [projectToDelete, setProjectToDelete] = useState<{ id: string; name: string } | null>(null)
  const [permissionDeniedPath, setPermissionDeniedPath] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const activeRowRef = useRef<HTMLButtonElement>(null)

  const visibleProjects = useMemo(() => sortProjects(filterProjects(projects, query)), [projects, query])
  const activeProjectId = visibleProjects[activeIndex]
    ? `split-new-session-option-${visibleProjects[activeIndex]!.id}`
    : undefined

  useEffect(() => {
    if (isOpen) {
      setCreating(false)
      setError(null)
      setQuery('')
      setActiveIndex(0)
      setShowBrowser(false)
      setShowCreateProject(false)
      setPermissionDeniedPath(null)
      setProjectToDelete(null)
      if (shouldAutofocus()) inputRef.current?.focus()
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return
    activeRowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, activeIndex, visibleProjects])

  const handleSelect = async (projectId: string) => {
    if (creating) return
    setCreating(true)
    setError(null)
    try {
      const session = await createSession(projectId)
      if (!session) {
        setError(
          t({
            en: 'Could not create the session — please try again.',
            fr: 'Impossible de créer la session — veuillez réessayer.',
          }),
        )
        return
      }
      await openPane(session.id, { focus: true })
      resetPendingSessionCreate()
      onClose()
    } catch {
      setError(
        t({
          en: 'Could not create the session — please try again.',
          fr: 'Impossible de créer la session — veuillez réessayer.',
        }),
      )
    } finally {
      setCreating(false)
    }
  }

  const handleAddExisting = async (path: string) => {
    const result = await addProjectFromFolder(path)
    if (result.ok) {
      setShowBrowser(false)
      setError(null)
      return
    }
    if (result.permissionDeniedPath) {
      setShowBrowser(false)
      setPermissionDeniedPath(result.permissionDeniedPath)
      return
    }
    setShowBrowser(false)
    setError(t({ en: 'Could not add the project.', fr: 'Impossible d’ajouter le projet.' }))
  }

  const handleDeleteClick = (project: { id: string; name: string }, event: MouseEvent) => {
    event.stopPropagation()
    setProjectToDelete(project)
  }

  const handleConfirmDelete = async () => {
    const project = projectToDelete
    setProjectToDelete(null)
    if (!project) return
    const deleted = await deleteProject(project.id)
    if (!deleted) {
      setError(t({ en: 'Could not delete the project.', fr: 'Impossible de supprimer le projet.' }))
      return
    }
    setActiveIndex(0)
  }

  const retryPermissionDenied = async () => {
    const path = permissionDeniedPath
    setPermissionDeniedPath(null)
    if (!path) return
    const result = await addProjectFromFolder(path)
    if (!result.ok) setError(t({ en: 'Could not add the project.', fr: 'Impossible d’ajouter le projet.' }))
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    handleModalNavigation(
      event,
      visibleProjects.length - 1,
      setActiveIndex,
      () => {
        const project = visibleProjects[activeIndex]
        if (project) void handleSelect(project.id)
      },
      () => {
        if (query) {
          setQuery('')
          setActiveIndex(0)
        } else {
          onClose()
        }
      },
    )
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t({ en: 'New session', fr: 'Nouvelle session' })}
      size="lg"
      scrollable={false}
      footer={
        <div className="flex items-center justify-between flex-wrap gap-3">
          {projects.length > 0 && (
            <p className="text-[11px] text-text-muted">
              {t({ en: '↑ ↓ to navigate · Enter to select', fr: '↑ ↓ pour naviguer · Entrée pour sélectionner' })}
            </p>
          )}
          <div className="flex items-center gap-2 ml-auto">
            <Button variant="secondary" onClick={() => setShowBrowser(true)} data-testid="new-session-add-existing">
              <span className="flex items-center gap-1.5">
                <FolderIcon className="w-4 h-4" />
                {t({ en: 'Add project', fr: 'Ajouter un projet' })}
              </span>
            </Button>
            <Button
              variant="secondary"
              onClick={() => setShowCreateProject(true)}
              data-testid="new-session-new-project"
            >
              <span className="flex items-center gap-1.5">
                <PlusMdIcon className="w-4 h-4" />
                {t({ en: 'New project', fr: 'Nouveau projet' })}
              </span>
            </Button>
          </div>
        </div>
      }
    >
      {error && (
        <div className="mb-3 px-3 py-2 rounded bg-accent-error/10 border border-accent-error/30 text-sm text-accent-error">
          {error}
        </div>
      )}
      {projects.length === 0 ? (
        <p className="text-sm text-text-muted">
          {t({
            en: 'No projects yet — add one with “Add project” or “New project” below.',
            fr: 'Aucun projet pour l’instant — ajoutez-en un avec « Ajouter un projet » ou « Nouveau projet » ci-dessous.',
          })}
        </p>
      ) : (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
          <div className="relative shrink-0">
            <SearchIcon className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActiveIndex(0)
              }}
              onKeyDown={handleKeyDown}
              placeholder={t({ en: 'Search projects…', fr: 'Rechercher des projets…' })}
              className="pl-9 w-full"
              aria-label={t({ en: 'Search projects', fr: 'Rechercher des projets' })}
              role="combobox"
              aria-expanded="true"
              aria-controls="split-new-session-project-list"
              aria-activedescendant={activeProjectId}
            />
          </div>
          {visibleProjects.length === 0 ? (
            <p className="text-sm text-text-muted">
              {t({ en: 'No projects match', fr: 'Aucun projet ne correspond' })}
            </p>
          ) : (
            <ScrollArea className="-mx-4 -mb-4 flex-1 min-h-0">
              <div
                id="split-new-session-project-list"
                role="listbox"
                aria-label={t({ en: 'Projects', fr: 'Projets' })}
                className="flex flex-col gap-1 pl-4 pr-1"
              >
                {visibleProjects.map((project, index) => {
                  const isActive = index === activeIndex
                  return (
                    <div
                      key={project.id}
                      data-project-row
                      data-project-active={isActive || undefined}
                      data-starred={project.isStarred || undefined}
                      onMouseEnter={() => setActiveIndex(index)}
                      className={`group flex items-center gap-1 rounded pr-1 transition-colors ${
                        isActive ? 'bg-accent-primary/10' : 'hover:bg-bg-tertiary/70'
                      }`}
                    >
                      <button
                        ref={isActive ? activeRowRef : undefined}
                        id={`split-new-session-option-${project.id}`}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => void handleSelect(project.id)}
                        disabled={creating}
                        className="flex items-center gap-3 rounded px-3 py-2 text-left disabled:opacity-50 flex-1 min-w-0"
                      >
                        {project.isStarred ? (
                          <StarFilledIcon className="w-4 h-4 text-yellow-500 shrink-0" />
                        ) : (
                          <FolderIcon className="w-4 h-4 text-accent-primary shrink-0" />
                        )}
                        <span className="font-medium text-sm shrink-0">{project.name}</span>
                        <span className="text-xs text-text-muted truncate ml-auto min-w-0">
                          {truncateMiddle(project.workdir, 48)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(event) => handleDeleteClick(project, event)}
                        className="shrink-0 p-1.5 rounded text-text-muted hover:text-accent-error hover:bg-accent-error/10 transition-colors"
                        title={t({ en: 'Delete project', fr: 'Supprimer le projet' })}
                        aria-label={t({ en: 'Delete project', fr: 'Supprimer le projet' })}
                        data-testid={`delete-project-${project.id}`}
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </ScrollArea>
          )}
        </div>
      )}
      {showBrowser && (
        <DirectoryBrowser
          initialPath={baseWorkdir ?? undefined}
          onSelect={(path) => void handleAddExisting(path)}
          onClose={() => setShowBrowser(false)}
        />
      )}
      {showCreateProject && (
        <CreateProjectModal
          isOpen={showCreateProject}
          onClose={() => setShowCreateProject(false)}
          onCreated={() => setShowCreateProject(false)}
        />
      )}
      {projectToDelete && (
        <DeleteProjectConfirmationModal
          isOpen={true}
          onClose={() => setProjectToDelete(null)}
          projectName={projectToDelete.name}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}
      {permissionDeniedPath && (
        <PermissionDeniedModal
          isOpen={true}
          onClose={() => setPermissionDeniedPath(null)}
          path={permissionDeniedPath}
          onRetry={() => void retryPermissionDenied()}
        />
      )}
    </Modal>
  )
}
