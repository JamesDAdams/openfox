import { memo, useEffect, useMemo, useState } from 'react'
import type { Message } from '@shared/types.js'
import type { PendingPathConfirmation as StorePendingPathConfirmation } from '../../stores/session/types'
import { useT } from '../../hooks/useT'
import { useSessionScope, useScopedPaneState } from '../../stores/session/session-scope'
import { ChevronDownIcon, ChevronRightIcon } from '../shared/icons'
import { AssistantMessage } from './AssistantMessage'
import { MessageElements, MessageStatusNotices } from './MessageElements'
import { formatTime } from '../../lib/format-stats'
import { formatToolArgs } from '../../lib/formatToolArgs'
import { splitActivityParts, summarizeActivity } from './activity-turn'

// Per-turn expand overrides, keyed by the turn's first message id, so a manual
// toggle survives scroll-driven remounts within a session.
const expandOverrides = new Map<string, boolean>()
const MAX_EXPAND_OVERRIDES = 500

interface TimingEntry {
  start: number
  end?: number
}
const activityTiming = new Map<string, TimingEntry>()
const MAX_TIMING_ENTRIES = 500

function getTiming(turnId: string): TimingEntry {
  let entry = activityTiming.get(turnId)
  if (!entry) {
    if (activityTiming.size >= MAX_TIMING_ENTRIES) {
      const oldest = activityTiming.keys().next().value
      if (oldest !== undefined) activityTiming.delete(oldest)
    }
    entry = { start: Date.now() }
    activityTiming.set(turnId, entry)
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
  sessionId,
}: ActivityLineProps) {
  const t = useT()
  const scopeId = useSessionScope()
  const pendingConfirmations = useScopedPaneState(
    scopeId,
    (pane) => pane.pendingPathConfirmations,
    (state) => state.pendingPathConfirmations,
    EMPTY_CONFIRMATIONS,
  )
  const pendingIds = useMemo(() => pendingCallBaseIds(pendingConfirmations ?? []), [pendingConfirmations])
  const [, forceRender] = useState(0)
  const expanded = expandOverrides.get(turnId) ?? false

  const summary = summarizeActivity(messages, pendingIds)
  const isActive = summary.isStreaming && summary.kind !== 'done'

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!isActive) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [isActive])

  const timing = getTiming(turnId)
  if (isActive) {
    timing.end = undefined
  } else if (timing.end === undefined) {
    timing.end = Date.now()
  }
  const end = timing.end ?? now
  const elapsedSec = isActive ? (now - timing.start) / 1000 : (end - timing.start) / 1000
  const durationSec = summary.thinkingDuration ?? elapsedSec

  const toggle = () => {
    if (!expandOverrides.has(turnId) && expandOverrides.size >= MAX_EXPAND_OVERRIDES) {
      const oldest = expandOverrides.keys().next().value
      if (oldest !== undefined) expandOverrides.delete(oldest)
    }
    expandOverrides.set(turnId, !expanded)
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
      <div className="feed-item">
        <div
          className="cursor-pointer text-text-muted text-sm bg-secondary rounded p-1.5 mb-1 flex items-center gap-1.5"
          onClick={handleClick}
          aria-expanded={true}
          title={t({ en: 'Click to collapse activity', fr: 'Cliquer pour replier l’activité' })}
        >
          <ChevronDownIcon className="w-3 h-3 shrink-0" />
          <span className="truncate">{renderSummary()}</span>
        </div>
        {messages.map((message) => (
          <AssistantMessage
            key={message.id}
            message={message}
            showStats={showStats}
            showThinking={showThinking}
            showVerboseToolOutput={showVerboseToolOutput}
            sessionId={sessionId}
          />
        ))}
      </div>
    )
  }

  const { above, below } = splitActivityParts(messages, showStats, pendingIds)

  const renderPart = (entry: {
    message: Message
    elements: NonNullable<ReturnType<typeof splitActivityParts>['outside']>[number]['elements']
  }) => (
    <div key={entry.message.id} className="min-w-0">
      <MessageElements
        message={entry.message}
        elements={entry.elements}
        showVerboseToolOutput={showVerboseToolOutput}
      />
      <MessageStatusNotices message={entry.message} />
    </div>
  )

  return (
    <div className="feed-item">
      {above.map(renderPart)}
      <div
        className="cursor-pointer text-text-muted text-sm italic bg-secondary rounded p-1.5 flex items-center gap-1.5"
        onClick={handleClick}
        aria-expanded={false}
        title={t({ en: 'Click to show all activity', fr: 'Cliquer pour tout afficher' })}
      >
        <ChevronRightIcon className="w-3 h-3 shrink-0" />
        <span className={`truncate ${isActive ? 'animate-pulse' : ''}`}>{renderSummary()}</span>
      </div>
      {below.map(renderPart)}
    </div>
  )
})
