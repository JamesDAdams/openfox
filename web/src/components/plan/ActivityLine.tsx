import { memo, useEffect, useMemo, useState } from 'react'
import type { Message } from '@shared/types.js'
import type { PendingPathConfirmation as StorePendingPathConfirmation } from '../../stores/session/types'
import { useT } from '../../hooks/useT'
import { useSessionScope, useScopedPaneState } from '../../stores/session/session-scope'
import { ChevronDownIcon, ChevronRightIcon } from '../shared/icons'
import { ThinkingBlockToggle } from '../shared/ThinkingBlockToggle'
import { MessageElements, MessageStatusNotices } from './MessageElements'
import { formatTime } from '../../lib/format-stats'
import { formatToolArgs } from '../../lib/formatToolArgs'
import { splitActivitySegments, summarizeActivityEntries, type ActivitySegment } from './activity-turn'
import type { DisplayElement } from './message-elements'

// Per-segment expand overrides, keyed by turn + segment id, so a manual toggle
// survives scroll-driven remounts within a session.
const expandOverrides = new Map<string, boolean>()
const MAX_EXPAND_OVERRIDES = 500

interface TimingEntry {
  start: number
  end?: number
}
const activityTiming = new Map<string, TimingEntry>()
const MAX_TIMING_ENTRIES = 500

function getTiming(key: string): TimingEntry {
  let entry = activityTiming.get(key)
  if (!entry) {
    if (activityTiming.size >= MAX_TIMING_ENTRIES) {
      const oldest = activityTiming.keys().next().value
      if (oldest !== undefined) activityTiming.delete(oldest)
    }
    entry = { start: Date.now() }
    activityTiming.set(key, entry)
  }
  return entry
}

const EMPTY_CONFIRMATIONS: StorePendingPathConfirmation[] = []

function pendingCallBaseIds(confirmations: StorePendingPathConfirmation[]): Set<string> {
  const ids = new Set<string>()
  for (const confirmation of confirmations) {
    ids.add(confirmation.callId)
    ids.add(confirmation.callId.replace(/-\d+$/, ''))
  }
  return ids
}

/**
 * Tool calls waiting on a path confirmation for the current pane. Shared by the
 * main feed and the sub-agent panels so a pending confirmation is never folded
 * into a collapsed activity line.
 */
export function usePendingConfirmationIds(): Set<string> {
  const scopeId = useSessionScope()
  const pendingConfirmations = useScopedPaneState(
    scopeId,
    (pane) => pane.pendingPathConfirmations,
    (state) => state.pendingPathConfirmations,
    EMPTY_CONFIRMATIONS,
  )
  return useMemo(() => pendingCallBaseIds(pendingConfirmations ?? []), [pendingConfirmations])
}

function ProcessSegmentRow({
  segmentKey,
  entries,
  pendingIds,
  showThinking,
  showVerboseToolOutput,
}: {
  segmentKey: string
  entries: Array<{ message: Message; elements: DisplayElement[] }>
  pendingIds: Set<string>
  showThinking: boolean
  showVerboseToolOutput: boolean
}) {
  const t = useT()
  const [, forceRender] = useState(0)
  const expanded = expandOverrides.get(segmentKey) ?? false
  const summary = summarizeActivityEntries(entries, pendingIds)
  const isActive = summary.isStreaming && summary.kind !== 'done'

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!isActive) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [isActive])

  const timing = getTiming(segmentKey)
  if (isActive) {
    timing.end = undefined
  } else if (timing.end === undefined) {
    timing.end = Date.now()
  }
  const end = timing.end ?? now
  const elapsedSec = isActive ? (now - timing.start) / 1000 : (end - timing.start) / 1000
  const durationSec = summary.thinkingDuration ?? elapsedSec

  const toggle = () => {
    if (!expandOverrides.has(segmentKey) && expandOverrides.size >= MAX_EXPAND_OVERRIDES) {
      const oldest = expandOverrides.keys().next().value
      if (oldest !== undefined) expandOverrides.delete(oldest)
    }
    expandOverrides.set(segmentKey, !expanded)
    forceRender((n) => n + 1)
  }

  const handleClick = () => {
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed) return
    toggle()
  }

  const renderSummary = () => {
    if (summary.kind === 'thinking') {
      return t({ en: 'Thinking… ({{time}})', fr: 'Réflexion… ({{time}})' }, { time: formatTime(elapsedSec) })
    }
    if (summary.kind === 'running_tool') {
      const name = summary.tool?.name ?? summary.preparedTool?.name ?? ''
      const args = summary.tool
        ? formatToolArgs(summary.tool.name, summary.tool.args)
        : (summary.preparedTool?.arguments ?? '')
      const detail = args.length > 60 ? args.slice(0, 57) + '…' : args
      return t(
        { en: 'Running {{tool}} {{args}} {{time}}', fr: 'Exécution de {{tool}} {{args}} {{time}}' },
        { tool: name, args: detail, time: formatTime(elapsedSec) },
      )
    }
    const parts: string[] = []
    if (durationSec !== undefined) {
      parts.push(
        t({ en: 'Thought for {{time}}', fr: 'A réfléchi pendant {{time}}' }, { time: formatTime(durationSec) }),
      )
    }
    if (summary.toolCallCount > 0) {
      parts.push(t({ en: '{{count}} tool calls', fr: '{{count}} appels d’outils' }, { count: summary.toolCallCount }))
    }
    return parts.length > 0 ? parts.join(' · ') : t({ en: 'Activity', fr: 'Activité' })
  }

  if (expanded) {
    return (
      <div className="my-1">
        <div
          className="cursor-pointer text-text-muted text-sm bg-secondary rounded p-1.5 mb-1 flex items-center gap-1.5"
          onClick={handleClick}
          aria-expanded={true}
          title={t({ en: 'Click to collapse activity', fr: 'Cliquer pour replier l’activité' })}
        >
          <ChevronDownIcon className="w-3 h-3 shrink-0" />
          <span className="truncate">{renderSummary()}</span>
        </div>
        <div className="space-y-1 pl-2 border-l border-border/60">
          {entries.map((entry) => {
            const nonThinking = entry.elements.filter((el) => el.type !== 'thinking')
            const thinkingElements = entry.elements.filter(
              (el): el is Extract<DisplayElement, { type: 'thinking' }> => el.type === 'thinking',
            )
            return (
              <div key={entry.message.id} data-testid={`expanded-${entry.message.id}`} className="space-y-1 min-w-0">
                {thinkingElements.map((thinking, idx) => (
                  <ThinkingBlockToggle
                    key={`${entry.message.id}-thinking-${idx}`}
                    messageId={`${entry.message.id}-thinking-${idx}`}
                    content={thinking.content}
                    isStreaming={Boolean(entry.message.isStreaming)}
                    thinkingFinished={!entry.message.isStreaming || nonThinking.length > 0}
                    thinkingDuration={entry.message.stats?.thinkingDuration}
                    showThinking={showThinking}
                  />
                ))}
                {nonThinking.length > 0 && (
                  <MessageElements
                    message={entry.message}
                    elements={nonThinking}
                    showVerboseToolOutput={showVerboseToolOutput}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div
      className="cursor-pointer text-text-muted text-sm italic bg-secondary rounded p-1.5 my-1 flex items-center gap-1.5"
      onClick={handleClick}
      aria-expanded={false}
      title={t({ en: 'Click to show all activity', fr: 'Cliquer pour tout afficher' })}
    >
      <ChevronRightIcon className="w-3 h-3 shrink-0" />
      <span className={`truncate ${isActive ? 'animate-pulse' : ''}`}>{renderSummary()}</span>
    </div>
  )
}

interface ActivityLineProps {
  turnId: string
  messages: Message[]
  showStats?: boolean
  showThinking?: boolean
  showVerboseToolOutput?: boolean
  sessionId?: string
}

export const ActivityLine = memo(function ActivityLine({
  turnId,
  messages,
  showStats = true,
  showThinking = true,
  showVerboseToolOutput = true,
}: ActivityLineProps) {
  const pendingIds = usePendingConfirmationIds()
  const segments = splitActivitySegments(messages, showStats, pendingIds)

  const renderOutside = (segment: Extract<ActivitySegment, { kind: 'outside' }>) =>
    segment.entries.map((entry) => (
      <div key={`${segment.id}-${entry.message.id}`} className="min-w-0">
        <MessageElements
          message={entry.message}
          elements={entry.elements}
          showVerboseToolOutput={showVerboseToolOutput}
        />
        <MessageStatusNotices message={entry.message} />
      </div>
    ))

  return (
    <div className="feed-item">
      {segments.map((segment) =>
        segment.kind === 'process' ? (
          <ProcessSegmentRow
            key={segment.id}
            segmentKey={`${turnId}:${segment.id}`}
            entries={segment.entries}
            pendingIds={pendingIds}
            showThinking={showThinking}
            showVerboseToolOutput={showVerboseToolOutput}
          />
        ) : (
          renderOutside(segment)
        ),
      )}
    </div>
  )
})
