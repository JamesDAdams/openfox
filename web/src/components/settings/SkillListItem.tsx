import type { SkillInfo } from '../../lib/skills-actions'
import { Toggle } from '../shared/Toggle'
import { CRUDListItemSimple } from './CRUDListItem'
import { ApmBadge } from './ApmBadge'
import { formatTokens } from '../../lib/mcp-utils'
import { useT } from '../../hooks/useT'

interface SkillListItemProps {
  skill: SkillInfo
  isBuiltIn: boolean
  isConfirmingDelete: boolean
  onView: () => void
  onEdit?: () => void
  onDuplicate: () => void
  onDelete?: () => void
  onToggle: () => void
  readOnly?: boolean
}

export function SkillListItem({
  skill,
  isBuiltIn,
  isConfirmingDelete,
  onView,
  onEdit,
  onDuplicate,
  onDelete,
  onToggle,
  readOnly = false,
}: SkillListItemProps) {
  const t = useT()

  const locked = readOnly || skill.apm === true

  return (
    <CRUDListItemSimple
      id={skill.id}
      name={skill.name}
      description={skill.description}
      extraBadge={
        skill.apm || (skill.estimatedTokens !== undefined && skill.estimatedTokens > 0) ? (
          <>
            {skill.apm ? <ApmBadge /> : null}
            {skill.estimatedTokens !== undefined && skill.estimatedTokens > 0 ? (
              <span className="text-xs text-text-muted">
                {t(
                  { en: '{{tokens}} tokens', fr: '{{tokens}} tokens' },
                  { tokens: formatTokens(skill.estimatedTokens) },
                )}
              </span>
            ) : null}
          </>
        ) : undefined
      }
      isBuiltIn={isBuiltIn}
      isConfirmingDelete={isConfirmingDelete}
      onView={onView}
      onEdit={locked ? undefined : onEdit}
      onDuplicate={onDuplicate}
      onDelete={locked ? undefined : onDelete}
      actions={
        <Toggle
          enabled={skill.enabled}
          onClick={onToggle}
          label={t({ en: 'Activation for {{name}}', fr: 'Activation pour {{name}}' }, { name: skill.name })}
        />
      }
    />
  )
}
