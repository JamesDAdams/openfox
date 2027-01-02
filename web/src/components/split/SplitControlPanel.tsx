import { useEffect, useMemo, useState } from 'react'
import { useSessionStore } from '../../stores/session'
import { SessionScopeProvider } from '../../stores/session/session-scope'
import { useProjects } from '../../hooks/useProjects'
import { useResizable } from '../../hooks/useResizable'
import { useEdgePeek } from '../../hooks/useEdgePeek'
import { useSetting } from '../../hooks/useSetting'
import { useSidebarStore } from '../../stores/sidebar'
import { SETTINGS_KEYS } from '../../lib/resources'
import { ResizeHandle } from '../shared/ResizeHandle'
import { SessionSidebar } from '../plan/SessionSidebar'
import { ChevronUpIcon, ChevronDownIcon, XCloseIcon, PlusIcon, PencilIcon, FolderIcon } from '../shared/icons'
import { Tooltip } from '../shared/Tooltip'
import { RunningDotsLoader } from '../shared/RunningDotsLoader'
import { pathBasename } from '../../lib/path'
import { Modal } from '../shared/Modal'
import { ModalFooter } from '../shared/ModalFooter'
import { SplitNewSessionModal } from './SplitNewSessionModal'
import { OPEN_NEW_SESSION_EVENT } from '../../lib/new-session-event'
import type { SplitLayoutMode } from '../../lib/splitPersistence'
import type { SessionSummary } from '@shared/types.js'
import { useT } from '../../hooks/useT'

function sessionLabel(sessionId: string, title: string | undefined): string {
  return title ?? sessionId.slice(0, 8)
}

interface SplitControlPanelProps {
  collapsed?: boolean
  layout: SplitLayoutMode
  onLayoutChange: (layout: SplitLayoutMode) => void
}

/**
 * Left control column of the split view: the open panes (with close and
 * reorder controls), optionally the focused session's right-sidebar contents
 * (criteria, Git projects / multi-repo plugin, dev server) when moved to the
 * left via Display settings, followed by every session across projects.
 */
export function SplitControlPanel({ collapsed = false, layout, onLayoutChange }: SplitControlPanelProps) {
  const t = useT()
  const [newSessionOpen, setNewSessionOpen] = useState(false)
  const [otherCollapsed, setOtherCollapsed] = useState(true)
  const [renameTarget, setRenameTarget] = useState<{ sessionId: string; value: string } | null>(null)
  const openSessionIds = useSessionStore((state) => state.openSessionIds)
  const focusedSessionId = useSessionStore((state) => state.focusedSessionId ?? state.currentSession?.id)
  const panes = useSessionStore((state) => state.panes)
  const sessions = useSessionStore((state) => state.sessions)
  const focusPane = useSessionStore((state) => state.focusPane)
  const closePane = useSessionStore((state) => state.closePane)
  const reorderPane = useSessionStore((state) => state.reorderPane)
  const openPane = useSessionStore((state) => state.openPane)
  const isPaneOpen = useSessionStore((state) => state.isPaneOpen)
  const { projects } = useProjects()
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])
  const sessionById = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions])
  const moveRightToLeft = useSetting(SETTINGS_KEYS.DISPLAY_MOVE_RIGHT_SIDEBAR_TO_LEFT, 'true').value === 'true'
  const edgePeek = useEdgePeek('split', collapsed)

  const { width, handleMouseDown } = useResizable({
    initialWidth: moveRightToLeft ? 340 : 264,
    minWidth: 200,
    maxWidth: 600,
    direction: 'left',
  })

  useEffect(() => {
    const handler = () => setNewSessionOpen(true)
    window.addEventListener(OPEN_NEW_SESSION_EVENT, handler)
    return () => window.removeEventListener(OPEN_NEW_SESSION_EVENT, handler)
  }, [])

  useEffect(() => {
    useSidebarStore.getState().setLeftWidth(width)
  }, [width])

  const focusedSession = focusedSessionId ? panes[focusedSessionId]?.session : undefined
  const focusedWorkdir = focusedSession?.workspace ?? focusedSession?.workdir

  const sortedSessions = useMemo(() => {
    return [...sessions].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
  }, [sessions])

  const handleSessionClick = (session: SessionSummary) => {
    if (isPaneOpen(session.id)) {
      focusPane(session.id)
    } else {
      void openPane(session.id, { focus: true })
    }
  }

  const renderSession = (session: SessionSummary) => {
    const open = isPaneOpen(session.id)
    return (
      <li
        key={session.id}
        className="flex items-center gap-1.5 rounded px-1.5 py-1 cursor-pointer hover:bg-bg-tertiary/50"
        onClick={() => handleSessionClick(session)}
        data-session-item={session.id}
        title={
          open
            ? t({ en: 'Focus pane', fr: 'Se concentrer sur le panneau' })
            : t({ en: 'Open in split view', fr: 'Ouvrir en vue divisée' })
        }
      >
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            session.isRunning ? 'bg-emerald-400 animate-pulse' : 'bg-text-muted/40'
          }`}
        />
        <span className="flex flex-col min-w-0 flex-1">
          <span className="text-sm text-text-primary truncate">{sessionLabel(session.id, session.title)}</span>
          <span className="text-[10px] text-accent-primary truncate">
            {projectById.get(session.projectId)?.name ?? session.projectId.slice(0, 8)}
          </span>
        </span>
        {session.isRunning ? <RunningDotsLoader className="ml-auto mr-0.5" /> : null}
      </li>
    )
  }

  const isVisible = !collapsed || edgePeek.peeking

  return (
    <>
      {edgePeek.active && !edgePeek.peeking && (
        <div
          data-testid="split-edge-trigger"
          className="absolute left-0 top-0 h-full z-40"
          style={{ width: edgePeek.triggerWidth }}
          onMouseMove={edgePeek.onTriggerMouseMove}
        />
      )}
      <aside
        data-testid="split-control-panel"
        style={isVisible ? { width } : undefined}
        onMouseLeave={collapsed && edgePeek.peeking ? edgePeek.hide : undefined}
        className={`@container shrink-0 border-r border-border bg-secondary flex flex-col min-h-0 ${
          collapsed
            ? edgePeek.peeking
              ? 'absolute left-0 top-0 z-50 h-full shadow-lg'
              : 'w-0 overflow-hidden border-r-0'
            : 'relative'
        }`}
        aria-hidden={!isVisible}
      >
        {!collapsed && <ResizeHandle side="right" onMouseDown={handleMouseDown} />}

        <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-border shrink-0">
          <span className="hidden min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-text-muted @[240px]:inline">
            {t({ en: 'Split view', fr: 'Vue divisée' })}
          </span>
          <div
            className="flex items-center rounded bg-bg-tertiary p-0.5 min-w-0"
            role="group"
            aria-label={t({ en: 'Pane layout', fr: 'Disposition des panneaux' })}
          >
            <button
              type="button"
              onClick={() => onLayoutChange('single')}
              className={`min-w-0 truncate px-1.5 py-0.5 rounded text-[9px] font-medium leading-none transition-colors ${
                layout === 'single'
                  ? 'bg-accent-primary/25 text-text-primary'
                  : 'text-text-muted hover:text-text-primary'
              }`}
              title={t({ en: 'Show one pane at a time', fr: 'Afficher un panneau à la fois' })}
              aria-label={t({ en: 'Single layout', fr: 'Disposition unique' })}
              aria-pressed={layout === 'single'}
            >
              {t({ en: 'Single', fr: 'Seul' })}
            </button>
            <button
              type="button"
              onClick={() => onLayoutChange('columns')}
              className={`min-w-0 truncate px-1.5 py-0.5 rounded text-[9px] font-medium leading-none transition-colors ${
                layout === 'columns'
                  ? 'bg-accent-primary/25 text-text-primary'
                  : 'text-text-muted hover:text-text-primary'
              }`}
              title={t({ en: 'Stack panes as columns', fr: 'Empiler les panneaux en colonnes' })}
              aria-label={t({ en: 'Columns layout', fr: 'Disposition en colonnes' })}
              aria-pressed={layout === 'columns'}
            >
              {t({ en: 'Columns', fr: 'Colonnes' })}
            </button>
            <button
              type="button"
              onClick={() => onLayoutChange('grid')}
              className={`min-w-0 truncate px-1.5 py-0.5 rounded text-[9px] font-medium leading-none transition-colors ${
                layout === 'grid' ? 'bg-accent-primary/25 text-text-primary' : 'text-text-muted hover:text-text-primary'
              }`}
              title={t({ en: 'Arrange panes in a grid', fr: 'Disposer les panneaux en grille' })}
              aria-label={t({ en: 'Grid layout', fr: 'Disposition en grille' })}
              aria-pressed={layout === 'grid'}
            >
              {t({ en: 'Grid', fr: 'Grille' })}
            </button>
          </div>
          <span className="shrink-0 text-xs text-text-muted ml-auto">{openSessionIds.length}</span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="px-3 pt-3 pb-2">
            <div className="flex items-center mb-1">
              <h2 className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                {t({ en: 'Open panes', fr: 'Panneaux ouverts' })}
              </h2>
              <button
                type="button"
                onClick={() => setNewSessionOpen(true)}
                className="ml-auto p-0.5 rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary transition-colors"
                title={t({ en: 'New session', fr: 'Nouvelle session' })}
                aria-label={t({ en: 'New session', fr: 'Nouvelle session' })}
              >
                <PlusIcon className="w-3.5 h-3.5" />
              </button>
            </div>
            {openSessionIds.length === 0 ? (
              <p className="text-xs text-text-muted">
                {t({
                  en: 'No panes open — pick a session below.',
                  fr: 'Aucun panneau ouvert — choisissez une session ci-dessous.',
                })}
              </p>
            ) : (
              <ul className="space-y-0.5">
                {openSessionIds.map((sessionId, index) => {
                  const focused = sessionId === focusedSessionId
                  const summary = sessionById.get(sessionId)
                  const title = sessionLabel(sessionId, panes[sessionId]?.session?.metadata?.title ?? summary?.title)
                  const workspace = panes[sessionId]?.session?.workspace ?? summary?.workspace
                  const isRunning = panes[sessionId]?.session?.isRunning ?? summary?.isRunning ?? false
                  return (
                    <li
                      key={sessionId}
                      className={`group relative flex items-center gap-1.5 rounded pl-1.5 pr-1 py-1 cursor-pointer ${
                        focused ? 'bg-bg-tertiary' : 'hover:bg-bg-tertiary'
                      }`}
                      onClick={() => focusPane(sessionId)}
                      data-open-pane={sessionId}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          focused ? 'bg-accent-primary' : 'bg-text-muted/40'
                        }`}
                      />
                      {workspace ? (
                        <Tooltip
                          position="right"
                          content={t({
                            en: `Workspace: ${pathBasename(workspace)}`,
                            fr: `Espace de travail : ${pathBasename(workspace)}`,
                          })}
                        >
                          <span data-testid={`pane-workspace-icon-${sessionId}`} data-workspace={workspace}>
                            <FolderIcon className="w-3 h-3 text-accent-primary shrink-0" />
                          </span>
                        </Tooltip>
                      ) : null}
                      <span className="text-sm text-text-primary truncate flex-1 min-w-0" title={title}>
                        {title}
                      </span>
                      {isRunning ? (
                        <RunningDotsLoader className="ml-auto mr-0.5 transition-opacity group-hover:opacity-0" />
                      ) : null}
                      <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded bg-bg-tertiary opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            reorderPane(sessionId, -1)
                          }}
                          disabled={index === 0}
                          className="p-0.5 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary disabled:opacity-30 disabled:cursor-default"
                          title={t({ en: 'Move pane left', fr: 'Déplacer le panneau à gauche' })}
                          aria-label={t({ en: 'Move pane left', fr: 'Déplacer le panneau à gauche' })}
                        >
                          <ChevronUpIcon className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            reorderPane(sessionId, 1)
                          }}
                          disabled={index === openSessionIds.length - 1}
                          className="p-0.5 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary disabled:opacity-30 disabled:cursor-default"
                          title={t({ en: 'Move pane right', fr: 'Déplacer le panneau à droite' })}
                          aria-label={t({ en: 'Move pane right', fr: 'Déplacer le panneau à droite' })}
                        >
                          <ChevronDownIcon className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setRenameTarget({ sessionId, value: title })
                          }}
                          className="p-0.5 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary"
                          title={t({ en: 'Rename session', fr: 'Renommer la session' })}
                          aria-label={t({ en: 'Rename session', fr: 'Renommer la session' })}
                        >
                          <PencilIcon className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            closePane(sessionId)
                          }}
                          className="p-0.5 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary"
                          title={t({ en: 'Close pane', fr: 'Fermer le panneau' })}
                          aria-label={t({ en: 'Close pane', fr: 'Fermer le panneau' })}
                        >
                          <XCloseIcon className="w-3 h-3" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="px-3 pt-3 pb-4">
            <section data-testid="sessions-section-other" data-collapsed={otherCollapsed ? 'true' : 'false'}>
              <button
                type="button"
                onClick={() => setOtherCollapsed(!otherCollapsed)}
                aria-expanded={!otherCollapsed}
                aria-label={t({ en: 'Toggle other sessions', fr: 'Afficher ou masquer les autres sessions' })}
                className="flex items-center gap-1.5 mb-0.5 w-full text-left"
              >
                <ChevronDownIcon
                  className="w-3 h-3 text-text-muted transition-transform"
                  rotate={otherCollapsed ? -90 : 0}
                />
                <span className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                  {t({ en: 'Others', fr: 'Autres' })}
                </span>
                <span className="text-[10px] text-text-muted">{sortedSessions.length}</span>
              </button>
              {otherCollapsed ? null : sortedSessions.length === 0 ? (
                <p className="text-xs text-text-muted">
                  {t({ en: 'No sessions yet.', fr: 'Aucune session pour l’instant.' })}
                </p>
              ) : (
                <ul className="space-y-0.5">{sortedSessions.map(renderSession)}</ul>
              )}
            </section>
          </div>

          {moveRightToLeft && focusedSessionId && (
            <div className="px-3 pt-3 pb-4 border-t border-border" data-testid="split-docked-session-sidebar">
              <SessionScopeProvider value={focusedSessionId}>
                <SessionSidebar workdir={focusedWorkdir} />
              </SessionScopeProvider>
            </div>
          )}
        </div>
        <SplitNewSessionModal isOpen={newSessionOpen} onClose={() => setNewSessionOpen(false)} />
        <Modal
          isOpen={renameTarget !== null}
          onClose={() => setRenameTarget(null)}
          title={t({ en: 'Rename session', fr: 'Renommer la session' })}
          size="sm"
          footer={
            <ModalFooter
              onCancel={() => setRenameTarget(null)}
              onSave={() => {
                const name = renameTarget?.value.trim()
                if (!renameTarget || !name) return
                void useSessionStore.getState().renameSession(renameTarget.sessionId, name)
                setRenameTarget(null)
              }}
              saving={false}
              saveDisabled={!renameTarget?.value.trim()}
              saveLabel={t({ en: 'Rename', fr: 'Renommer' })}
            />
          }
        >
          <input
            type="text"
            value={renameTarget?.value ?? ''}
            onChange={(e) => setRenameTarget((t0) => (t0 ? { ...t0, value: e.target.value } : t0))}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              const name = renameTarget?.value.trim()
              if (!renameTarget || !name) return
              void useSessionStore.getState().renameSession(renameTarget.sessionId, name)
              setRenameTarget(null)
            }}
            onFocus={(e) => e.target.select()}
            className="w-full px-3 py-2 text-sm text-text-primary bg-bg-tertiary border border-border rounded focus:outline-none focus:ring-1 focus:ring-accent-primary"
            autoFocus
          />
        </Modal>
      </aside>
    </>
  )
}
