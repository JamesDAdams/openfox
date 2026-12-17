import { Toggle } from '../shared/Toggle'
import { formatTokens } from '../../lib/mcp-utils'
import { useT } from '../../hooks/useT'
import { SkillFolder, useExpandedGroups } from './SkillFolder'
import type { SkillInfo } from '../../lib/skills-actions'

interface AutoSkillsListProps {
  skills: SkillInfo[]
  selected: string[]
  onChange: (skillIds: string[]) => void
  disabled?: boolean
}

/** Skill selection list grouped by skill folder, mirroring the Settings → Skills layout. */
export function AutoSkillsList({ skills, selected, onChange, disabled = false }: AutoSkillsListProps) {
  const t = useT()
  const { expandedGroups, toggleGroup } = useExpandedGroups()

  const toggleSkill = (skillId: string) => {
    if (disabled) return
    onChange(selected.includes(skillId) ? selected.filter((id) => id !== skillId) : [...selected, skillId])
  }

  const renderSkill = (skill: SkillInfo) => (
    <div
      key={skill.id}
      className="flex items-center justify-between gap-3 p-3 rounded border border-border bg-bg-tertiary"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-text-primary text-sm font-medium">{skill.name}</span>
          <span className="text-text-muted text-xs font-mono">{skill.id}</span>
          {skill.estimatedTokens !== undefined && skill.estimatedTokens > 0 && (
            <span className="text-xs text-text-muted">
              {t({ en: '{{tokens}} tokens', fr: '{{tokens}} tokens' }, { tokens: formatTokens(skill.estimatedTokens) })}
            </span>
          )}
        </div>
        {skill.description && <p className="text-text-muted text-xs truncate">{skill.description}</p>}
      </div>
      <div className="flex-shrink-0">
        <Toggle
          enabled={selected.includes(skill.id)}
          onClick={() => toggleSkill(skill.id)}
          disabled={disabled}
          label={t({ en: 'Auto-load {{name}}', fr: 'Chargement automatique de {{name}}' }, { name: skill.name })}
        />
      </div>
    </div>
  )

  const isProjectSkill = (skill: SkillInfo) => skill.source === 'project-openfox' || skill.source === 'project-shared'
  const globalSkills = skills.filter((skill) => !isProjectSkill(skill))
  const projectSkills = skills.filter(isProjectSkill)
  const showHeadings = globalSkills.length > 0 && projectSkills.length > 0

  const renderGroup = (group: string, groupSkills: SkillInfo[]) => {
    const totalGroupTokens = groupSkills.reduce((sum, skill) => sum + (skill.estimatedTokens ?? 0), 0)
    const allSelected = groupSkills.every((skill) => selected.includes(skill.id))

    const toggleGroupSelection = () => {
      if (disabled) return
      const ids = groupSkills.map((skill) => skill.id)
      onChange(
        allSelected
          ? selected.filter((id) => !ids.includes(id))
          : [...selected, ...ids.filter((id) => !selected.includes(id))],
      )
    }

    return (
      <SkillFolder
        key={group}
        group={group}
        count={groupSkills.length}
        totalTokens={totalGroupTokens}
        allEnabled={allSelected}
        onToggleAll={toggleGroupSelection}
        expanded={expandedGroups.has(group)}
        onToggleExpand={() => toggleGroup(group)}
      >
        {groupSkills.map(renderSkill)}
      </SkillFolder>
    )
  }

  const renderSection = (sectionSkills: SkillInfo[]) => {
    const ungrouped = sectionSkills.filter((skill) => !skill.group)
    const groups = sectionSkills
      .filter((skill) => Boolean(skill.group))
      .reduce<Record<string, SkillInfo[]>>((acc, skill) => {
        const group = skill.group!
        ;(acc[group] ??= []).push(skill)
        return acc
      }, {})

    return (
      <>
        {ungrouped.map(renderSkill)}
        {Object.keys(groups)
          .sort()
          .map((group) => renderGroup(group, groups[group]!))}
      </>
    )
  }

  if (skills.length === 0) {
    return (
      <p className="text-xs text-text-muted">
        {t({ en: 'No enabled skills available.', fr: 'Aucune compétence activée disponible.' })}
      </p>
    )
  }

  return (
    <div className="space-y-2">
      {globalSkills.length > 0 && (
        <div className="space-y-2">
          {showHeadings && (
            <h3 className="text-xs font-medium text-text-secondary uppercase tracking-wide">
              {t({ en: 'Global', fr: 'Globales' })}
            </h3>
          )}
          {renderSection(globalSkills)}
        </div>
      )}
      {projectSkills.length > 0 && (
        <div className="space-y-2 border-t border-border pt-2">
          {showHeadings && (
            <h3 className="text-xs font-medium text-text-secondary uppercase tracking-wide">
              {t({ en: 'Project', fr: 'Projet' })}
            </h3>
          )}
          {renderSection(projectSkills)}
        </div>
      )}
    </div>
  )
}
