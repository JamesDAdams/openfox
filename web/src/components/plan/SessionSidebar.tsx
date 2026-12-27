import { useState } from 'react'
import { useT } from '../../hooks/useT'
import { mergeLiveStats } from '@shared/stats.js'
import { useGitStatus } from '../../hooks/useGitStatus'
import { useScopedContext, useScopedPaneState } from '../../stores/session/session-scope'
import { SETTINGS_KEYS } from '../../lib/resources'
import { useSetting } from '../../hooks/useSetting'
import { authFetch } from '../../lib/api'
import { pathBasename } from '../../lib/path'
import { formatTime, formatSpeed } from '../../lib/format-stats'
import { formatMetadataKeyLabel } from '../../lib/metadata-keys'
import { StatsModal } from './StatsModal'
import { MetadataEntries, MetadataSectionHeader } from '../shared/MetadataEntries'
import { MetadataModal } from '../shared/MetadataModal'
import { CriteriaEditor } from './CriteriaEditor'
import { DevServerFooter } from './DevServerFooter'
import { BackgroundProcesses } from './BackgroundProcesses'
import { PluginZone } from '../plugins/PluginZone'
import { WorkspaceBranchSection } from './WorkspaceBranchSection'
import { ContextPopover } from './ContextPopover'
import type { SessionStatsSummary } from '@shared/types.js'

interface SessionSidebarProps {
  workdir?: string
  /** Hide the sidebar context meter when it is shown in the pane header instead. */
  hideContext?: boolean
}

export function SessionSidebar({ workdir, hideContext = false }: SessionSidebarProps) {
  const t = useT()
  const [showStatsModal, setShowStatsModal] = useState(false)
  const [activeMetadataKey, setActiveMetadataKey] = useState<string | null>(null)

  const { branch } = useGitStatus()
  const { currentSession: session, sessionId } = useScopedContext()
  const sessionStats = useScopedPaneState(
    sessionId,
    (pane) => pane.sessionStats,
    (state) => state.sessionStats,
    null,
  )
  const liveTurnStats = useScopedPaneState(
    sessionId,
    (pane) => pane.liveTurnStats,
    (state) => state.liveTurnStats,
    null,
  )
  // The server computes the headline over the whole session (every context
  // window) and ships it lean. While a turn runs it streams the current
  // turn's cumulative stats after each LLM call — merge them on top so the
  // sidebar grows live and lands on the final numbers when the turn ends (the
  // live channel is cleared in the same frame the finished response lands in
  // the next server summary).
  const stats: SessionStatsSummary | null = liveTurnStats ? mergeLiveStats(sessionStats, liveTurnStats) : sessionStats

  const workspaceName = pathBasename(session?.workspace ?? '') || null

  const showEditorLink = useSetting(SETTINGS_KEYS.DISPLAY_SHOW_OPEN_IN_EDITOR).value === 'true'

  return (
    <div className="flex flex-col h-full">
      {/* Top section: AI Stats, Criteria, Metadata */}
      <div className="flex-1 space-y-4">
        {/* Context info */}
        {!hideContext && <ContextPopover variant="sidebar" />}

        {/* AI Stats at the top */}
        {stats && (
          <div>
            <button
              onClick={() => setShowStatsModal(true)}
              className="w-full flex items-center justify-center px-3 py-2 rounded bg-bg-tertiary hover:bg-bg-secondary transition-colors"
              title={t({
                en: 'View detailed response and call-level stats',
                fr: 'Voir les statistiques détaillées des réponses et des appels',
              })}
            >
              <div className="flex items-center gap-2 text-sm text-text-muted">
                <span className="text-text-secondary">{formatTime(stats.aiTime)}</span>
                <span className="w-px h-3 bg-border" />
                <span className="text-text-secondary">{formatSpeed(stats.avgPrefillSpeed)}</span>
                <span>pp</span>
                <span className="w-px h-3 bg-border" />
                <span className="text-text-secondary">{formatSpeed(stats.avgGenerationSpeed)}</span>
                <span>tg</span>
              </div>
            </button>

            <StatsModal
              isOpen={showStatsModal}
              onClose={() => setShowStatsModal(false)}
              summary={stats}
              sessionId={session?.id ?? ''}
            />
          </div>
        )}

        {/* Metadata sections */}
        <div>
          <button
            onClick={() => setActiveMetadataKey('criteria')}
            className="w-full text-left cursor-pointer hover:[&_h3]:text-accent-primary transition-colors"
          >
            <MetadataSectionHeader
              entries={session?.metadataEntries?.['criteria'] ?? []}
              title={t({ en: 'Acceptance Criteria', fr: 'Critères d’acceptation' })}
            />
          </button>
          {session && <CriteriaEditor entries={session?.metadataEntries?.['criteria'] ?? []} sessionId={session.id} />}
          {session &&
            (() => {
              const knownOrder = ['review_findings', 'todos']
              const all = session.metadataEntries ?? {}
              const known = knownOrder.filter((k) => k in all)
              const unknown = Object.keys(all)
                .filter((k) => k !== 'criteria' && !knownOrder.includes(k))
                .sort()
              return [...known, ...unknown]
                .filter((key) => (all[key]?.length ?? 0) > 0)
                .map((key) => (
                  <div key={key} className="mt-6">
                    <button
                      onClick={() => setActiveMetadataKey(key)}
                      className="w-full text-left cursor-pointer hover:[&_h3]:text-accent-primary transition-colors"
                    >
                      <MetadataSectionHeader entries={all[key]!} title={formatMetadataKeyLabel(key)} />
                    </button>
                    <MetadataEntries
                      entries={all[key]!}
                      onClearAll={async () => {
                        try {
                          await authFetch(`/api/sessions/${session.id}/metadata/${key}`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ entries: [] }),
                          })
                        } catch (e) {
                          console.error(`Failed to clear ${key}:`, e)
                        }
                      }}
                    />
                  </div>
                ))
            })()}
        </div>
      </div>

      {/* Bottom section: Git, Dev Server, Background Processes */}
      <div className="mt-auto pt-4 space-y-4">
        {/* Workspace & branch info — only shown for git repos. */}
        <PluginZone
          id="session.sidebar.git"
          context={{
            workspaceName: workspaceName ?? 'original',
            branch,
            workdir,
            sessionId: session?.id,
            projectId: session?.projectId,
          }}
        >
          <WorkspaceBranchSection
            workspaceName={workspaceName ?? 'original'}
            branch={branch}
            workdir={workdir}
            showEditorLink={showEditorLink}
            sessionId={session?.id ?? ''}
            projectId={session?.projectId ?? ''}
          />
        </PluginZone>

        {/* Dev Server — below separator */}
        <PluginZone id="session.sidebar.devserver" context={{ workdir, sessionId: session?.id }}>
          <DevServerFooter workdir={workdir} />
        </PluginZone>

        {/* Background Processes */}
        <BackgroundProcesses sessionId={session?.id} />
      </div>

      {/* Session footer zone */}
      <PluginZone id="session.footer" context={{ sessionId: session?.id, workdir }} />

      <MetadataModal
        isOpen={activeMetadataKey !== null}
        onClose={() => setActiveMetadataKey(null)}
        entries={session?.metadataEntries?.[activeMetadataKey ?? ''] ?? []}
        sessionId={session?.id ?? ''}
        metadataKey={activeMetadataKey ?? ''}
        title={formatMetadataKeyLabel(activeMetadataKey ?? '')}
      />
    </div>
  )
}
