import { useState, type ReactNode } from 'react'
import { Toggle } from '../shared/Toggle'
import { formatTokens } from '../../lib/mcp-utils'
import { useT } from '../../hooks/useT'
import { ApmBadge } from './ApmBadge'

export function useExpandedGroups() {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const toggleGroup = (group: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(group)) next.delete(group)
      else next.add(group)
      return next
    })
  }
  return { expandedGroups, toggleGroup }
}

interface SkillFolderProps {
  group: string
  count: number
  totalTokens: number
  allEnabled: boolean
  /** Every skill in the folder was deployed by APM. */
  apm?: boolean
  onToggleAll: () => void
  onToggleExpand: () => void
  expanded: boolean
  children: ReactNode
}

/** Collapsible skill folder header + body, shared by Settings → Skills and the auto-skills pickers. */
export function SkillFolder({
  group,
  count,
  totalTokens,
  allEnabled,
  apm = false,
  onToggleAll,
  onToggleExpand,
  expanded,
  children,
}: SkillFolderProps) {
  const t = useT()
  return (
    <div className="rounded border border-border bg-bg-tertiary overflow-hidden">
      <div
        className="flex items-center justify-between p-3 hover:bg-bg-primary/50 transition-colors cursor-pointer"
        onClick={onToggleExpand}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="text-sm font-medium text-text-primary">{group}</span>
          {apm && <ApmBadge />}
          <span className="text-xs text-text-muted">
            {t(
              {
                en: { one: '({{count}} skill)', other: '({{count}} skills)' },
                fr: { one: '({{count}} compétence)', other: '({{count}} compétences)' },
              },
              { count },
            )}
          </span>
          {totalTokens > 0 && (
            <span className="text-xs text-text-muted">
              {t({ en: '{{tokens}} tokens', fr: '{{tokens}} tokens' }, { tokens: formatTokens(totalTokens) })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          <Toggle
            enabled={allEnabled}
            onClick={onToggleAll}
            label={t(
              { en: 'Toggle all skills in {{group}}', fr: 'Basculer toutes les compétences dans {{group}}' },
              { group },
            )}
          />
          <span className="text-xs text-text-muted cursor-pointer" onClick={onToggleExpand}>
            {expanded ? '▲' : '▼'}
          </span>
        </div>
      </div>
      {expanded && <div className="border-t border-border p-2 space-y-2 bg-bg-secondary/30">{children}</div>}
    </div>
  )
}
