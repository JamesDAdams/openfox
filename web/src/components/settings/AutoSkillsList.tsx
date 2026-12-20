import { useState } from 'react'
import { Toggle } from '../shared/Toggle'
import { formatTokens } from '../../lib/mcp-utils'
import { useT } from '../../hooks/useT'
import { SkillFolder, useExpandedGroups } from './SkillFolder'
import { ApmBadge } from './ApmBadge'
import { SkillViewModal } from './SkillViewModal'
import type { SkillInfo } from '../../lib/skills-actions'

interface AutoSkillsListProps {
  skills: SkillInfo[]
  selected: string[]
  onChange: (skillIds: string[]) => void
  disabled?: boolean
  workdir?: string
}

/** Skill selection list grouped by skill folder, mirroring the Settings → Skills layout. */
export function AutoSkillsList({ skills, selected, onChange, disabled = false, workdir }: AutoSkillsListProps) {
  const t = useT()
  const { expandedGroups, toggleGroup } = useExpandedGroups()
  const [viewing, setViewing] = useState<SkillInfo | null>(null)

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
          {skill.apm && <ApmBadge />}
          {skill.estimatedTokens !== undefined && skill.estimatedTokens > 0 && (
            <span className="text-xs text-text-muted">
              {t({ en: '{{tokens}} tokens', fr: '{{tokens}} tokens' }, { tokens: formatTokens(skill.estimatedTokens) })}
            </span>
          )}
        </div>
        {skill.description && <p className="text-text-muted text-xs truncate">{skill.description}</p>}
      </div>
      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          type="button"
          onClick={() => setViewing(skill)}
          aria-label={t({ en: 'View {{name}}', fr: 'Voir {{name}}' }, { name: skill.name })}
          title={t({ en: 'View', fr: 'Voir' })}
          className="p-1.5 rounded text-text-muted hover:text-text-primary hover:bg-bg-primary transition-colors"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
            />
          </svg>
        </button>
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
        apm={groupSkills.every((skill) => skill.apm === true)}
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
      <SkillViewModal skill={viewing} workdir={workdir} onClose={() => setViewing(null)} />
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
