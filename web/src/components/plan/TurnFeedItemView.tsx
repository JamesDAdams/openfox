import type { Message } from '@shared/types.js'
import { ActivityLine } from './ActivityLine'
import { AssistantMessage } from './AssistantMessage'

/** The two collapsed/expanded process renderings shared by the feed and sub-agent panels. */
export type TurnFeedItem = { type: 'activity'; id: string; messages: Message[] } | { type: 'message'; message: Message }

interface TurnFeedItemViewProps {
  item: TurnFeedItem
  showStats: boolean
  showThinking: boolean
  showVerboseToolOutput: boolean
  sessionId?: string | undefined
  /** Keeps two panels' activity lines from sharing expand overrides (keyed per turn). */
  turnIdPrefix?: string | undefined
}

/**
 * Render one process item: a collapsed activity line for the turn, or the
 * assistant message itself. Shared by ChatFeedItems and SubAgentContainer so
 * their prop plumbing (and the activity-line contract) cannot drift.
 */
export function TurnFeedItemView({
  item,
  showStats,
  showThinking,
  showVerboseToolOutput,
  sessionId,
  turnIdPrefix = '',
}: TurnFeedItemViewProps) {
  if (item.type === 'activity') {
    return (
      <ActivityLine
        turnId={`${turnIdPrefix}${item.id}`}
        messages={item.messages}
        showStats={showStats}
        showThinking={showThinking}
        showVerboseToolOutput={showVerboseToolOutput}
        sessionId={sessionId}
      />
    )
  }
  return (
    <AssistantMessage
      message={item.message}
      showStats={showStats}
      showThinking={showThinking}
      showVerboseToolOutput={showVerboseToolOutput}
      sessionId={sessionId}
    />
  )
}
