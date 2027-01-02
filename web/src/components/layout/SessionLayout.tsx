import { ScrollArea } from '../shared/ScrollArea'
import { ResizeHandle } from '../shared/ResizeHandle'
import { PluginZone, usePrewarmZoneContent } from '../plugins/PluginZone'
import { PluginSidePanel } from '../plugins/PluginSidePanel'
import { DesktopBrowserPanel } from '../browser/DesktopBrowserPanel'
import { usePlugins } from '../../hooks/usePlugins'
import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { useScopedPaneState } from '../../stores/session/session-scope'
import { useResizable } from '../../hooks/useResizable'
import { useSidebarStore } from '../../stores/sidebar'
import { useEdgePeek } from '../../hooks/useEdgePeek'
import { useSetting } from '../../hooks/useSetting'
import { SETTINGS_KEYS } from '../../lib/resources'
import { SessionSidebar } from '../plan/SessionSidebar'

interface SessionLayoutProps {
  children: ReactNode
  criteriaSidebarOpen?: boolean
  /** When true, render the criteria sidebar as an overlay. When false, inline. */
  criteriaSidebarOverlay?: boolean
  onCriteriaSidebarToggle?: () => void
  /** When set, resolve the session/workdir from this pane instead of the focused session. */
  sessionId?: string | null
}

export function SessionLayout({
  children,
  criteriaSidebarOpen = true,
  criteriaSidebarOverlay = false,
  onCriteriaSidebarToggle,
  sessionId,
}: SessionLayoutProps) {
  const session = useScopedPaneState(
    sessionId,
    (pane) => pane.session ?? null,
    (state) => state.currentSession,
    null,
  )

  const { width: rightSidebarWidth, handleMouseDown: handleResizeMouseDown } = useResizable({
    initialWidth: 320,
    minWidth: 240,
    maxWidth: 600,
    direction: 'right',
  })

  useEffect(() => {
    useSidebarStore.getState().setRightWidth(rightSidebarWidth)
  }, [rightSidebarWidth])

  const moveRightToLeft = useSetting(SETTINGS_KEYS.DISPLAY_MOVE_RIGHT_SIDEBAR_TO_LEFT, 'true').value === 'true'
  const effectiveCriteriaOpen = !moveRightToLeft && criteriaSidebarOpen

  const edgePeek = useEdgePeek('right', !moveRightToLeft && !criteriaSidebarOpen && !criteriaSidebarOverlay)

  const { contributions: pluginContributions } = usePlugins()
  const sidebarWorkdir = session?.workspace ?? session?.workdir
  const sidebarContext = {
    workdir: sidebarWorkdir,
    sessionId: session?.id,
    projectId: session?.projectId,
  }
  // Warm the sidebar zones' contentSources while the sidebar is collapsed so
  // the very first edge-peek hover paints the plugin cards, not the fallback.
  usePrewarmZoneContent(['session.sidebar.git', 'session.sidebar.devserver'], sidebarContext, pluginContributions)

  return (
    <div className="relative h-full overflow-hidden">
      {/* Backdrop - overlay mode only, when sidebar is open */}
      {effectiveCriteriaOpen && criteriaSidebarOverlay && (
        <div className="absolute inset-0 bg-secondary/50 z-40" onClick={onCriteriaSidebarToggle} />
      )}

      {/* Main Content */}
      <div className="flex h-full">
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-secondary">
          <PluginZone
            id="session.content"
            context={{
              ...(session?.id ? { sessionId: session.id } : {}),
              ...(session?.workdir ? { workdir: session.workdir } : {}),
              ...(session?.projectId ? { projectId: session.projectId } : {}),
            }}
            className="flex-1 min-w-0 flex flex-col overflow-hidden"
          >
            {children}
          </PluginZone>
        </div>

        <PluginSidePanel sessionId={session?.id} workdir={sidebarWorkdir} projectId={session?.projectId} />
        <DesktopBrowserPanel />

        {moveRightToLeft ? null : criteriaSidebarOverlay ? (
          /* Overlay sidebar - floats over the feed so it keeps its full width */
          <aside
            className={`bg-secondary transition-all duration-300 ease-in-out absolute right-0 top-0 h-full z-50 ${
              effectiveCriteriaOpen ? 'w-[320px] translate-x-0 border-l border-border' : 'w-[320px] translate-x-full'
            }`}
          >
            <div className="h-full p-4">
              <ScrollArea className="h-full [&_.os-viewport]:!flex [&_.os-viewport]:!flex-col">
                <SessionSidebar workdir={session?.workspace ?? session?.workdir} />
              </ScrollArea>
            </div>
          </aside>
        ) : effectiveCriteriaOpen ? (
          /* Inline sidebar - flex item sharing the row with the feed */
          <aside className="shrink-0 border-l border-border bg-secondary relative" style={{ width: rightSidebarWidth }}>
            <ResizeHandle side="left" onMouseDown={handleResizeMouseDown} />
            <ScrollArea className="h-full p-4 [&_.os-viewport]:!flex [&_.os-viewport]:!flex-col">
              <SessionSidebar workdir={session?.workspace ?? session?.workdir} />
            </ScrollArea>
          </aside>
        ) : edgePeek.peeking ? (
          /* Edge-hover peek - floating overlay, persisted state untouched */
          <aside
            data-testid="criteria-edge-peek"
            className="absolute right-0 top-0 z-50 h-full bg-secondary border-l border-border"
            style={{ width: rightSidebarWidth }}
            onMouseLeave={edgePeek.hide}
          >
            <div className="h-full p-4">
              <ScrollArea className="h-full [&_.os-viewport]:!flex [&_.os-viewport]:!flex-col">
                <SessionSidebar workdir={session?.workspace ?? session?.workdir} />
              </ScrollArea>
            </div>
          </aside>
        ) : (
          <aside className="w-0 shrink-0 overflow-hidden border-l-0" />
        )}

        {edgePeek.active && !edgePeek.peeking && (
          <div
            data-testid="criteria-edge-trigger"
            className="absolute right-0 top-0 h-full z-40"
            style={{ width: edgePeek.triggerWidth }}
            onMouseMove={edgePeek.onTriggerMouseMove}
          />
        )}
      </div>
    </div>
  )
}
