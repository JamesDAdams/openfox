import { useEffect, useRef, useState } from 'react'
import { useSessionStore } from '../../stores/session'
import { SessionPane } from './SessionPane'
import { SplitControlPanel } from './SplitControlPanel'
import { readClosedPaneIds, readSplitLayoutMode, writeSplitLayoutMode } from '../../lib/splitPersistence'
import { useT } from '../../hooks/useT'

interface SplitViewProps {
  /** When false the left control column collapses (toggled from the header). */
  controlOpen?: boolean
}

export function SplitView({ controlOpen = true }: SplitViewProps) {
  const t = useT()
  const panes = useSessionStore((state) => state.panes)
  const openSessionIds = useSessionStore((state) => state.openSessionIds)
  const focusedSessionId = useSessionStore((state) => state.focusedSessionId ?? state.currentSession?.id)
  const focusPane = useSessionStore((state) => state.focusPane)
  const closePane = useSessionStore((state) => state.closePane)
  const openPane = useSessionStore((state) => state.openPane)
  const sessions = useSessionStore((state) => state.sessions)
  const listHomeSessions = useSessionStore((state) => state.listHomeSessions)
  const [layout, setLayout] = useState(readSplitLayoutMode)

  // Auto-open every running session as a pane when landing in the split view.
  // Once auto-opened, a session is remembered so closing its pane keeps it
  // closed instead of reopening on the next session-list refresh — and so is a
  // pane the user closed explicitly, which lives in localStorage because a ref
  // is forgotten on every reload.
  const autoOpenedRef = useRef(new Set<string>())
  useEffect(() => {
    // Panes the user closed explicitly are persisted by the store; a ref is
    // forgotten on every reload, so ask localStorage instead.
    const closed = new Set(readClosedPaneIds())
    const candidates = sessions.filter(
      (session) =>
        session.isRunning &&
        !openSessionIds.includes(session.id) &&
        !autoOpenedRef.current.has(session.id) &&
        !closed.has(session.id),
    )
    if (candidates.length === 0) return
    const hadPanes = openSessionIds.length > 0
    for (const session of candidates) autoOpenedRef.current.add(session.id)
    candidates.forEach((session, index) => {
      void openPane(session.id, { focus: !hadPanes && index === 0 })
    })
  }, [sessions, openSessionIds, openPane])

  useEffect(() => {
    writeSplitLayoutMode(layout)
  }, [layout])

  // Keep the control-panel session list fresh while the split view is the
  // active route. Sessions created, renamed or deleted in other windows — and
  // in other projects, which the server's session.created broadcast skips for
  // a differently-focused client — only reach this window via a poll.
  useEffect(() => {
    void listHomeSessions()
    const interval = setInterval(() => void listHomeSessions(), 20_000)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void listHomeSessions()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [listHomeSessions])

  const singleSessionId =
    (focusedSessionId && (openSessionIds.includes(focusedSessionId) || panes[focusedSessionId])
      ? focusedSessionId
      : openSessionIds[0]) ?? null

  const panesArea =
    openSessionIds.length === 0 ? (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-text-muted px-4 text-center">
          {t({
            en: 'No panes open — pick a session on the left to open it in split view.',
            fr: 'Aucun panneau ouvert — choisissez une session à gauche pour l’ouvrir en vue divisée.',
          })}
        </p>
      </div>
    ) : layout === 'single' ? (
      <div className="flex flex-1 min-w-0 min-h-0">
        {singleSessionId && (
          <SessionPane
            key={singleSessionId}
            className="flex-1"
            sessionId={singleSessionId}
            controlOpen={controlOpen}
            focused
            onFocus={() => focusPane(singleSessionId)}
            onClose={() => closePane(singleSessionId)}
          />
        )}
      </div>
    ) : layout === 'columns' ? (
      <div className="flex gap-px bg-border flex-1 min-w-0 min-h-0">
        {openSessionIds.map((sessionId) => {
          const focused = sessionId === focusedSessionId
          return (
            <SessionPane
              key={sessionId}
              className="flex-1"
              sessionId={sessionId}
              controlOpen={controlOpen}
              focused={focused}
              onFocus={() => focusPane(sessionId)}
              onClose={() => closePane(sessionId)}
            />
          )
        })}
      </div>
    ) : (
      <div
        className={`grid gap-px bg-border flex-1 min-w-0 min-h-0 ${
          openSessionIds.length <= 1 ? 'grid-cols-1' : 'grid-cols-2'
        }`}
      >
        {openSessionIds.map((sessionId) => {
          const focused = sessionId === focusedSessionId
          return (
            <SessionPane
              key={sessionId}
              sessionId={sessionId}
              controlOpen={controlOpen}
              focused={focused}
              onFocus={() => focusPane(sessionId)}
              onClose={() => closePane(sessionId)}
            />
          )
        })}
      </div>
    )

  return (
    <div className="relative flex-1 min-w-0 flex h-full min-h-0 bg-primary">
      <SplitControlPanel collapsed={!controlOpen} layout={layout} onLayoutChange={setLayout} />
      {panesArea}
    </div>
  )
}
