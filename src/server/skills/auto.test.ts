import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./registry.js', () => ({
  loadAllSkills: vi.fn(),
  isSkillEnabled: vi.fn(),
}))

vi.mock('../tools/load-skill.js', () => ({
  formatSkillPrompt: (skill: { prompt: string }) => skill.prompt,
}))

import { loadAllSkills, isSkillEnabled } from './registry.js'
import { resolveAutoSkills, buildAutoSkillsSection, buildAgentAutoSkillsSection } from './auto.js'
import type { SkillDefinition } from './types.js'

function skill(id: string, prompt: string): SkillDefinition {
  return {
    metadata: { id, name: `${id} name`, description: 'd', version: '1.0.0' },
    prompt,
  } as SkillDefinition
}

describe('skills/auto', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isSkillEnabled).mockReturnValue(true)
  })

  it('resolves requested skills and skips unknown or disabled', async () => {
    vi.mocked(loadAllSkills).mockResolvedValue([skill('ponytail', 'PONY'), skill('scripts', 'SCRIPTS')])
    vi.mocked(isSkillEnabled).mockImplementation((id: string) => id !== 'scripts')

    const resolved = await resolveAutoSkills(['ponytail', 'scripts', 'missing'], '/cfg', '/proj')

    expect(resolved.map((s) => s.metadata.id)).toEqual(['ponytail'])
    expect(loadAllSkills).toHaveBeenCalledWith('/cfg', '/proj')
  })

  it('returns [] without loading skills when no ids requested', async () => {
    expect(await resolveAutoSkills([], '/cfg', '/proj')).toEqual([])
    expect(loadAllSkills).not.toHaveBeenCalled()
  })

  it('builds a section containing each skill prompt', () => {
    const section = buildAutoSkillsSection([skill('ponytail', 'PONY'), skill('scripts', 'SCRIPTS')])
    expect(section).toContain('## SKILL: ponytail name')
    expect(section).toContain('PONY')
    expect(section).toContain('SCRIPTS')
  })

  it('builds an agent autoSkills section from agent metadata', async () => {
    vi.mocked(loadAllSkills).mockResolvedValue([skill('ponytail', 'PONY')])

    const section = await buildAgentAutoSkillsSection({ metadata: { autoSkills: ['ponytail'] } }, '/cfg', '/proj')

    expect(section).toContain('PONY')
  })

  it('returns empty string for agents without autoSkills', async () => {
    const section = await buildAgentAutoSkillsSection({ metadata: {} }, '/cfg', '/proj')
    expect(section).toBe('')
    expect(loadAllSkills).not.toHaveBeenCalled()
  })
})
