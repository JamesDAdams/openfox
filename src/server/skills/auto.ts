import { loadAllSkills, isSkillEnabled } from './registry.js'
import { formatSkillPrompt } from '../tools/load-skill.js'
import type { SkillDefinition } from './types.js'

/**
 * Resolve auto-loaded skill IDs to enabled skill definitions.
 * Unknown or disabled IDs are skipped silently.
 */
export async function resolveAutoSkills(
  skillIds: string[],
  configDir: string,
  workdir: string,
): Promise<SkillDefinition[]> {
  if (skillIds.length === 0) return []
  const all = await loadAllSkills(configDir, workdir)
  const result: SkillDefinition[] = []
  for (const id of [...new Set(skillIds)]) {
    if (!isSkillEnabled(id)) continue
    const skill = all.find((s) => s.metadata.id === id)
    if (skill) result.push(skill)
  }
  return result
}

/** Project autoSkills merged with an agent's autoSkills, deduplicated by id. */
export function mergeAutoSkillIds(projectSkillIds: string[], agentSkillIds: string[] = []): string[] {
  return [...new Set([...projectSkillIds, ...agentSkillIds])]
}

/** Resolve the skill definition shown by the auto-loaded skill indicator. */
export function formatAutoSkillPrompt(skill: SkillDefinition): string {
  return formatSkillPrompt(skill)
}

export function buildAutoSkillsSection(skills: SkillDefinition[]): string {
  return skills.map((skill) => `## SKILL: ${skill.metadata.name}\n\n${formatSkillPrompt(skill)}`).join('\n\n')
}

/**
 * Resolve an agent's autoSkills into a prompt section ('' when none resolve).
 */
export async function buildAgentAutoSkillsSection(
  agentDef: { metadata: { autoSkills?: string[] } },
  configDir: string,
  workdir: string,
): Promise<string> {
  const ids = agentDef.metadata.autoSkills ?? []
  if (ids.length === 0) return ''
  const skills = await resolveAutoSkills(ids, configDir, workdir)
  return buildAutoSkillsSection(skills)
}
