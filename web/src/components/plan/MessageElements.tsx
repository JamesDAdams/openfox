import { memo } from 'react'
import type { Message, MetadataEntry } from '@shared/types.js'
import { Markdown } from '../shared/Markdown'
import { useT } from '../../hooks/useT'
import { ToolCallDisplay } from '../shared/ToolCallDisplay'
import { ToolCallPreparing } from '../shared/ToolCallPreparing'
import { TodoListDisplay } from '../shared/TodoListDisplay'
import { AskUserCard } from '../shared/AskUserCard'
import { CriteriaGroupDisplay } from '../shared/CriteriaGroupDisplay'
import { InfoIcon, WarningSmallIcon } from '../shared/icons'
import { deriveToolCallStatus } from '../../lib/toolStatus'
import { formatTime } from '../../lib/format-stats'
import { useAgents } from '../../hooks/useAgents'
import { getAgentColor } from '../../lib/agents-actions'
import type { DisplayElement } from './message-elements'

interface MessageElementsProps {
  message: Message
  elements: DisplayElement[]
  showVerboseToolOutput?: boolean
  criteria?: MetadataEntry[]
}

export const MessageElements = memo(function MessageElements({
  message,
  elements,
  showVerboseToolOutput = true,
  criteria,
}: MessageElementsProps) {
  const t = useT()
  const { agents } = useAgents()

  return (
    <>
      {elements.map((element, i) => {
        switch (element.type) {
          case 'text':
            return (
              <div key={i} className="prose prose-sm prose-invert max-w-none feed-item">
                <Markdown content={element.content} isStreaming={message.isStreaming} />
              </div>
            )

          case 'preparing_tool_call':
            return (
              <ToolCallPreparing
                key={`preparing-${element.preparing.index}`}
                name={element.preparing.name}
                arguments={element.preparing.arguments}
                editContext={element.preparing.editContext}
                forceCompact={!showVerboseToolOutput}
              />
            )

          case 'tool_call': {
            const tc = element.toolCall
            const result = tc.result

            // Special: ask_user → inline question card
            if (tc.name === 'ask_user') {
              return <AskUserCard key={i} toolCall={tc} />
            }

            // Special: todo_write → inline todo list
            if (tc.name === 'todo_write') {
              const todosArg = tc.arguments['todos']
              // Defensive: ensure todos is an array (handle malformed LLM output)
              const todos = Array.isArray(todosArg) ? todosArg : []
              return <TodoListDisplay key={i} todos={todos} />
            }

            // Determine status from the result — a successful read whose
            // content merely mentions the "[interrupted by user]" marker
            // text is NOT an interrupted run (see deriveToolCallStatus).
            const status = deriveToolCallStatus(result)

            // Default: standard tool call display
            return (
              <ToolCallDisplay
                key={i}
                tool={tc.name}
                args={tc.arguments}
                status={status}
                variant="expandable"
                forceCompact={!showVerboseToolOutput}
                result={result?.output}
                error={result?.error}
                durationMs={result?.durationMs}
                diagnostics={result?.diagnostics}
                editContext={result?.editContext}
                startedAt={tc.startedAt}
                streamingOutput={tc.streamingOutput}
                metadata={result?.metadata}
                truncated={result?.truncated ?? false}
                callId={tc.id}
              />
            )
          }

          case 'criteria_group':
            return (
              <CriteriaGroupDisplay
                key={i}
                toolCalls={element.toolCalls}
                preparing={element.preparing}
                criteria={criteria}
              />
            )

          case 'stats': {
            const stats = element.stats
            if (!stats || 'error' in stats) return null
            const shortModel = stats.model.split('/').pop() ?? stats.model
            const modelLabel = stats.reasoningEffort ? `${shortModel}:${stats.reasoningEffort}` : shortModel
            const modeColor = getAgentColor(agents, stats.mode)
            const agentInfo = agents.find((a) => a.id === stats.mode)
            const modeName = agentInfo?.name ?? stats.mode
            const formatTokens = (n: number | null | undefined) => {
              if (typeof n !== 'number' || !Number.isFinite(n)) return null
              return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n.toString()
            }
            const formatSpeed = (n: number | null | undefined) => {
              if (typeof n !== 'number' || !Number.isFinite(n)) return null
              return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n.toFixed(1)
            }
            const formatUsage = (tokens: number | null | undefined, speed: number | null | undefined) => {
              const formattedTokens = formatTokens(tokens)
              const formattedSpeed = formatSpeed(speed)
              return formattedTokens !== null && formattedSpeed !== null
                ? `${formattedTokens} @ ${formattedSpeed}`
                : '—'
            }

            return (
              <div key={i} className="@container min-w-0">
                <div className="flex items-center justify-center gap-1 @[560px]:gap-1.5 text-[8.5px] @[460px]:text-[9.5px] @[600px]:text-[10px] text-text-muted whitespace-nowrap min-w-0 overflow-hidden">
                  <span className="hidden @[480px]:block flex-1 min-w-2 h-px bg-border" />
                  <span className="text-text-secondary truncate min-w-0">{modelLabel}</span>
                  <span className="text-text-muted shrink-0">·</span>
                  <span className="truncate min-w-0 shrink-0" style={{ color: modeColor }}>
                    {modeName}
                  </span>
                  <span className="text-text-muted shrink-0">·</span>
                  <span className="shrink-0">{formatTime(stats.totalTime)}</span>
                  {stats.toolTime > 0 && (
                    <>
                      <span className="text-text-muted shrink-0">·</span>
                      <span className="shrink-0">
                        {t({ en: '{{time}} tools', fr: '{{time}} outils' }, { time: formatTime(stats.toolTime) })}
                      </span>
                    </>
                  )}
                  <span className="text-text-muted shrink-0">·</span>
                  <span className="shrink-0">{formatUsage(stats.prefillTokens, stats.prefillSpeed)} pp</span>
                  <span className="text-text-muted shrink-0">·</span>
                  <span className="shrink-0">{formatUsage(stats.generationTokens, stats.generationSpeed)} tg</span>
                  <span className="text-text-muted shrink-0">·</span>
                  <button
                    type="button"
                    className="shrink-0 text-text-muted hover:text-text-secondary transition-colors"
                    title={t({ en: 'View detailed stats', fr: 'Voir les statistiques détaillées' })}
                    onClick={() => {
                      const event = new CustomEvent('open-turn-stats', { detail: { stats } })
                      window.dispatchEvent(event)
                    }}
                  >
                    <InfoIcon className="w-3 h-3" />
                  </button>
                  <span className="hidden @[480px]:block flex-1 min-w-2 h-px bg-border" />
                </div>
              </div>
            )
          }

          default:
            return null
        }
      })}
    </>
  )
})

export const MessageStatusNotices = memo(function MessageStatusNotices({ message }: { message: Message }) {
  const t = useT()
  return (
    <>
      {message.partial && (
        <div className="flex items-center gap-1.5 text-[10px] text-accent-warning mt-1">
          <WarningSmallIcon />
          <span>{t({ en: 'Aborted', fr: 'Interrompu' })}</span>
        </div>
      )}

      {message.completeReason === 'truncated' && (
        <div className="flex items-center gap-1.5 text-[10px] text-text-truncated mt-1">
          <WarningSmallIcon />
          <span>
            {t({
              en: 'Response was truncated — the model ran out of output tokens.',
              fr: 'Réponse tronquée — le modèle a épuisé ses jetons de sortie.',
            })}
          </span>
        </div>
      )}
    </>
  )
})
