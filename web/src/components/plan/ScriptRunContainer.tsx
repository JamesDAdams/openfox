import { memo, useState } from 'react'
import type { Message } from '@shared/types.js'
import { useT } from '../../hooks/useT'
import { ScrollArea } from '../shared/ScrollArea'
import { ScriptRunCard } from './ScriptRunCard'

/** Colour used for script messages in the chat feed (mirrors the server). */
const SCRIPT_COLOR = '#22c55e'

interface ScriptRunContainerProps {
  scriptName: string
  messages: Message[]
}

/**
 * One script run (command + output) as a single bordered card, like the
 * sub-agent panel: header with the script name, collapsible body.
 */
export const ScriptRunContainer = memo(function ScriptRunContainer({ scriptName, messages }: ScriptRunContainerProps) {
  const t = useT()
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="feed-item border border-border rounded overflow-hidden bg-secondary">
      <div
        data-testid="script-run-header"
        className="flex items-center justify-between gap-2 px-2 py-1 border-b"
        style={{ backgroundColor: `${SCRIPT_COLOR}20`, color: SCRIPT_COLOR, borderColor: `${SCRIPT_COLOR}4d` }}
      >
        <span className="text-xs font-medium truncate">{scriptName}</span>
        <button
          type="button"
          className="text-[10px] px-1.5 py-0.5 rounded bg-bg-tertiary"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? '▼' : '▶'} {t({ en: 'Expand', fr: 'Développer' })}
        </button>
      </div>
      <ScrollArea
        className={`${expanded ? 'max-h-[calc(100vh-16rem)]' : 'max-h-80'} p-2 transition-[max-height] duration-200`}
      >
        {messages.map((message) => (
          <ScriptRunCard
            key={message.id}
            message={message}
            variant={message.messageKind === 'auto-prompt' ? 'command' : 'output'}
          />
        ))}
      </ScrollArea>
    </div>
  )
})
