import { useEffect, useMemo, useRef, useState } from 'react'
import { useSessionStore } from '../../stores/session'
import { SessionScopeProvider } from '../../stores/session/session-scope'
import { useProjects } from '../../hooks/useProjects'
import { useResource } from '../../hooks/useResource'
import { useSetting } from '../../hooks/useSetting'
import { useTerminalStore } from '../../stores/terminal'
import { SETTINGS_KEYS, summariesResource } from '../../lib/resources'
import { PlanPanel } from '../plan/PlanPanel'
import { SidebarSummaryHeader } from '../plan/SidebarSummaryHeader'
import { TasksModal } from '../tasks/TasksModal'
import { ProjectSettingsModal } from '../settings/ProjectSettingsModal'
import { PluginZone } from '../plugins/PluginZone'
import { ProjectOpenMenu } from '../layout/ProjectOpenMenu'
import { DropdownMenu } from '../shared/DropdownMenu'
import { authFetch } from '../../lib/api'
import {
  XCloseIcon,
  MenuIcon,
  ChevronDownIcon,
  TasksIcon,
  TerminalIcon,
  ReloadIcon,
  FolderIcon,
  GearIcon,
  PlusIcon,
} from '../shared/icons'
import { Link } from 'wouter'
import { useT } from '../../hooks/useT'

// Container-query threshold is 768px; leave margin so the inline sidebar fits.
const CRITERIA_MIN_WIDTH = 788

interface SessionPaneProps {
  sessionId: string
  focused: boolean
  /** Whether the Split View left control panel is currently open. */
  controlOpen?: boolean
  onFocus: () => void
  onClose: () => void
  /** Extra classes for the outer pane element (e.g. flex sizing in columns mode). */
  className?: string
}

export function SessionPane({ sessionId, focused, controlOpen = true, onFocus, onClose, className }: SessionPaneProps) {
  const t = useT()
  const rootRef = useRef<HTMLDivElement>(null)
  // The criteria sidebar follows the pane's width regime: open inline on wide
  // panes, closed (mobile-like overlay) on narrow ones so the chat input stays
  // usable. Manual toggles win until the pane crosses the width threshold.
  const [criteriaOpen, setCriteriaOpen] = useState(false)
  const [wide, setWide] = useState(false)
  const overrideRef = useRef(false)
  const wideRef = useRef<boolean | null>(null)
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const wide = el.clientWidth >= CRITERIA_MIN_WIDTH
      if (wideRef.current !== null && wideRef.current !== wide) {
        overrideRef.current = false
      }
      wideRef.current = wide
      setWide(wide)
      if (!overrideRef.current) {
        setCriteriaOpen(wide)
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const pane = useSessionStore((state) => state.panes[sessionId])
  const projectId = pane?.session?.projectId
  const { projects } = useProjects()
  const project = projects.find((p) => p.id === projectId)
  const title = pane?.session?.metadata?.title ?? sessionId.slice(0, 8)
  const isRunning = pane?.session?.isRunning ?? false
  const confirmationsCount = pane?.pendingPathConfirmations.length ?? 0
  const questionsCount = pane?.pendingQuestions.length ?? 0
  const [tasksOpen, setTasksOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [creatingSession, setCreatingSession] = useState(false)
  const { data: countsData } = useResource(summariesResource, projectId ?? '')
  const runningTaskCount = countsData?.counts.running ?? 0
  const terminalIsOpen = useTerminalStore((state) => state.isOpen)
  const terminalTargetProjectId = useTerminalStore((state) => state.targetProjectId)
  const openTerminalFor = useTerminalStore((state) => state.openFor)
  const setTerminalOpen = useTerminalStore((state) => state.setOpen)
  const workdir = pane?.session?.workdir ?? project?.workdir
  const terminalWorkdir = pane?.session?.workspace ?? workdir
  const moveRightToLeft = useSetting(SETTINGS_KEYS.DISPLAY_MOVE_RIGHT_SIDEBAR_TO_LEFT, 'true').value === 'true'

  const paneContext = useMemo(
    () => ({
      ...(projectId ? { projectId } : {}),
      ...(project?.name ? { projectName: project.name } : {}),
      ...(workdir ? { workdir } : {}),
      sessionId,
    }),
    [projectId, project?.name, workdir, sessionId],
  )

  const attention = useMemo(() => {
    const badges: string[] = []
    if (questionsCount > 0) badges.push(`${questionsCount} question${questionsCount > 1 ? 's' : ''}`)
    if (confirmationsCount > 0) badges.push(`${confirmationsCount} confirmation${confirmationsCount > 1 ? 's' : ''}`)
    return badges
  }, [questionsCount, confirmationsCount])

  return (
    <div
      ref={rootRef}
      data-split-pane={sessionId}
      data-focused={focused ? 'true' : 'false'}
      className={`${className ?? ''} @container relative flex flex-col min-w-0 min-h-0 overflow-hidden ${
        focused ? 'ring-1 ring-inset ring-accent-primary/50' : ''
      }`}
      onClick={onFocus}
    >
      <div className="flex items-center gap-2 px-2 h-8 min-w-0 border-b border-border bg-secondary shrink-0">
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${isRunning ? 'bg-emerald-400 animate-pulse' : 'bg-text-muted/40'}`}
          title={isRunning ? 'Running' : 'Not running'}
        />
        {project ? (
          <DropdownMenu
            items={[
              {
                label: 'Manage tasks',
                icon: <TasksIcon className="w-4 h-4" />,
                onClick: () => setTasksOpen(true),
              },
              {
                label: 'Open project folder',
                icon: <FolderIcon className="w-4 h-4" />,
                onClick: () => {
                  void authFetch(`/api/projects/${project.id}/open-folder`).catch(() => {})
                },
              },
              {
                label: 'Edit project settings',
                icon: <GearIcon className="w-4 h-4" />,
                onClick: () => setSettingsOpen(true),
              },
            ]}
            minWidth="170px"
            trigger={
              <button
                type="button"
                title={project.name}
                className="text-[10px] font-semibold uppercase tracking-wide text-accent-primary shrink-0 max-w-[110px] flex items-center gap-0.5 hover:underline"
              >
                <span className="truncate">{project.name}</span>
                <ChevronDownIcon className="w-3 h-3 shrink-0" />
              </button>
            }
          />
        ) : (
          <span className="text-[10px] font-semibold uppercase tracking-wide text-accent-primary shrink-0 max-w-[80px] truncate">
            {projectId ? projectId.slice(0, 10) : '…'}
          </span>
        )}
        <div className="flex items-center gap-1 flex-1 min-w-0">
          {projectId ? (
            <Link
              href={`/p/${projectId}/s/${sessionId}`}
              className="text-xs text-text-primary truncate min-w-0 hover:underline"
              title={title}
              onClick={(e) => e.stopPropagation()}
            >
              {title}
            </Link>
          ) : (
            <span className="text-xs text-text-primary truncate min-w-0" title={title}>
              {title}
            </span>
          )}
          {projectId && (
            <button
              type="button"
              disabled={creatingSession}
              onClick={(e) => {
                e.stopPropagation()
                setCreatingSession(true)
                const state = useSessionStore.getState()
                void state
                  .createSession(projectId)
                  .then((created) => {
                    if (created) return state.openPane(created.id, { focus: true })
                    return undefined
                  })
                  .finally(() => setCreatingSession(false))
              }}
              className="p-0.5 rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary transition-colors shrink-0 disabled:opacity-50"
              title={t({ en: 'New session', fr: 'Nouvelle session' })}
              aria-label={t({ en: 'New session', fr: 'Nouvelle session' })}
              data-testid="pane-new-session"
            >
              <PlusIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {moveRightToLeft && !controlOpen && (
          <SessionScopeProvider value={sessionId}>
            <SidebarSummaryHeader visible embedded />
            <div className="w-px h-3.5 bg-border mx-0.5 shrink-0" />
          </SessionScopeProvider>
        )}
        {attention.length > 0 && (
          <span className="flex items-center gap-1 text-[10px] text-amber-400 shrink-0" title={attention.join(' · ')}>
            {attention.join(' · ')}
          </span>
        )}
        {projectId && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setTasksOpen(true)
            }}
            className="relative p-1 rounded hover:bg-bg-tertiary transition-colors text-text-muted hover:text-text-primary shrink-0"
            title={t({ en: 'Project tasks', fr: 'Tâches du projet' })}
            aria-label={t({ en: 'Open project tasks', fr: 'Ouvrir les tâches du projet' })}
            data-testid="pane-tasks"
          >
            <TasksIcon className="w-3.5 h-3.5" />
            {runningTaskCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-3 h-3 px-0.5 rounded-full bg-accent-success text-white text-[8px] font-semibold flex items-center justify-center">
                {runningTaskCount > 99 ? '99+' : runningTaskCount}
              </span>
            )}
          </button>
        )}
        {projectId && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (terminalIsOpen && terminalTargetProjectId === projectId) {
                setTerminalOpen(false)
              } else {
                openTerminalFor({ workdir: terminalWorkdir, projectId })
              }
            }}
            className={`p-1 rounded hover:bg-bg-tertiary transition-colors shrink-0 ${
              terminalIsOpen ? 'text-accent-primary' : 'text-text-muted hover:text-text-primary'
            }`}
            title={t({ en: 'Toggle terminal (double Ctrl)', fr: 'Basculer le terminal (Ctrl double)' })}
            aria-label={t({ en: 'Toggle terminal (double Ctrl)', fr: 'Basculer le terminal (Ctrl double)' })}
            data-testid="pane-terminal"
          >
            <TerminalIcon className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setRefreshing(true)
            void Promise.resolve(useSessionStore.getState().loadSession(sessionId, true)).finally(() =>
              setRefreshing(false),
            )
          }}
          disabled={refreshing}
          className="p-1 rounded hover:bg-bg-tertiary transition-colors text-text-muted hover:text-text-primary disabled:opacity-60 shrink-0"
          title={t({ en: 'Refresh session view', fr: 'Rafraîchir la vue de la session' })}
          aria-label={t({ en: 'Refresh session view', fr: 'Rafraîchir la vue de la session' })}
          data-testid="pane-refresh"
        >
          <ReloadIcon className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
        {project && (
          <div className="flex items-center shrink-0" onClick={(e) => e.stopPropagation()} data-testid="pane-open-menu">
            <ProjectOpenMenu projectId={project.id} compact />
          </div>
        )}
        <div className="flex items-center gap-1 shrink-0 [&_button]:!p-1" onClick={(e) => e.stopPropagation()}>
          <PluginZone id="session.header.actions" className="flex items-center gap-1 shrink-0" context={paneContext} />
        </div>
        {!moveRightToLeft && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              overrideRef.current = true
              setCriteriaOpen((open) => !open)
            }}
            className={`p-1 rounded hover:bg-bg-tertiary transition-colors shrink-0 ${
              criteriaOpen ? 'text-accent-primary' : 'text-text-muted hover:text-text-primary'
            }`}
            title={criteriaOpen ? 'Hide criteria sidebar' : 'Show criteria sidebar'}
            aria-label={criteriaOpen ? 'Hide criteria sidebar' : 'Show criteria sidebar'}
          >
            <MenuIcon className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onClose()
          }}
          className="p-1 rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary transition-colors shrink-0"
          title={t({ en: 'Close pane', fr: 'Fermer le panneau' })}
          aria-label={t({ en: 'Close pane', fr: 'Fermer le panneau' })}
        >
          <XCloseIcon className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 min-w-0 bg-primary relative">
        <PlanPanel
          sessionId={sessionId}
          criteriaSidebarOpen={moveRightToLeft ? controlOpen : criteriaOpen}
          criteriaSidebarOverlay={!wide}
          hideSummaryHeader={moveRightToLeft}
          onCriteriaSidebarToggle={() => {
            overrideRef.current = true
            setCriteriaOpen((o) => !o)
          }}
        />
      </div>

      {project && (
        <>
          <TasksModal isOpen={tasksOpen} onClose={() => setTasksOpen(false)} projectId={project.id} />
          <ProjectSettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} project={project} />
        </>
      )}
    </div>
  )
}
