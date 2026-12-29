import { memo, useState } from 'react'
import type { Message } from '@shared/types.js'
import { ThinkingBlockToggle } from '../shared/ThinkingBlockToggle'
import { useT } from '../../hooks/useT'
import { useSessionStore } from '../../stores/session'
import { forkSession, forkSessionErrorMessage } from '../../lib/api.js'
import { useLocation } from 'wouter'
import { copyToClipboard } from '../../lib/clipboard.js'
import { useContextMenu } from '../../hooks/useContextMenu'
import { useMessageContextMenu } from '../../hooks/useMessageContextMenu'
import { groupConsecutiveCriteria, messageToElements } from './message-elements'
import { MessageElements, MessageStatusNotices } from './MessageElements'

interface AssistantMessageProps {
  message: Message
  showStats?: boolean
  showThinking?: boolean
  showVerboseToolOutput?: boolean
  sessionId?: string
}

export const AssistantMessage = memo(function AssistantMessage({
  message,
  showStats = true,
  showThinking = true,
  showVerboseToolOutput = true,
  sessionId,
}: AssistantMessageProps) {
  const t = useT()
  const criteria = useSessionStore((state) => state.currentSession?.metadataEntries?.['criteria'])
  const rawElements = messageToElements(message, showStats)
  const hasThinking = rawElements.some((e) => e.type === 'thinking')
  const thinkingFinished = rawElements.some((e) => e.type !== 'thinking' && e.type !== 'stats')
  const thinkingContent = rawElements
    .filter((e) => e.type === 'thinking')
    .map((e) => e.content)
    .join('')
  const elements = groupConsecutiveCriteria(rawElements.filter((e) => e.type !== 'thinking'))
  const [forkPending, setForkPending] = useState(false)
  const [forkError, setForkError] = useState<string | null>(null)
  const [, navigate] = useLocation()
  const { onContextMenu, contextMenu, imageSrc } = useContextMenu()

  const handleCopy = () => {
    void copyToClipboard(message.content)
  }

  const handleFork = async () => {
    if (!sessionId || forkPending) return
    setForkPending(true)
    setForkError(null)
    const result = await forkSession(sessionId, message.id)
    setForkPending(false)
    if (result && 'session' in result) {
      navigate(`/p/${result.session.projectId}/s/${result.session.id}`)
    } else {
      setForkError(
        forkSessionErrorMessage(result) ??
          t({ en: 'Failed to fork session', fr: 'Échec de la duplication de la session' }),
      )
    }
  }

  const contextMenuItems = useMessageContextMenu(
    message,
    () => handleCopy(),
    () => void handleFork(),
    imageSrc,
  )

  if (elements.length === 0 && !hasThinking && !message.partial && message.completeReason !== 'truncated') {
    return null
  }

  return (
    <div className="feed-item" onContextMenu={(e) => onContextMenu(e, !!sessionId)}>
      <div className="min-w-0">
        {forkError && <p className="text-xs text-accent-error mb-1 ml-0.5">{forkError}</p>}
        {hasThinking && (
          <ThinkingBlockToggle
            messageId={message.id}
            content={thinkingContent}
            isStreaming={message.isStreaming ?? false}
            thinkingFinished={thinkingFinished}
            thinkingDuration={message.stats?.thinkingDuration}
            showThinking={showThinking}
          />
        )}
        <MessageElements
          message={message}
          elements={elements}
          showVerboseToolOutput={showVerboseToolOutput}
          criteria={criteria}
        />
        <MessageStatusNotices message={message} />
      </div>

      {contextMenu(contextMenuItems)}
    </div>
  )
})
