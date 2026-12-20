// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach } from 'vitest'
import { AutoSkillsList } from './AutoSkillsList'
import type { SkillInfo } from '../../lib/skills-actions'

function skill(id: string, group?: string, source: SkillInfo['source'] = 'selected'): SkillInfo {
  return {
    id,
    name: id.toUpperCase(),
    description: `${id} desc`,
    version: '1.0.0',
    enabled: true,
    source,
    path: `/skills/${id}`,
    legacy: false,
    readOnly: false,
    warnings: [],
    ...(group ? { group } : {}),
  }
}

afterEach(cleanup)

describe('AutoSkillsList', () => {
  it('renders ungrouped skills directly and groups the rest in a collapsible folder', async () => {
    const user = userEvent.setup()
    render(
      <AutoSkillsList
        skills={[skill('ponytail', 'Ponytail'), skill('ponytail-audit', 'Ponytail'), skill('handoff')]}
        selected={[]}
        onChange={vi.fn()}
      />,
    )

    expect(screen.getByText('HANDOFF')).toBeTruthy()
    expect(screen.getByText('Ponytail')).toBeTruthy()
    expect(screen.queryByText('PONYTAIL')).toBeNull()

    await user.click(screen.getByText('Ponytail'))
    expect(screen.getByText('PONYTAIL')).toBeTruthy()
  })

  it('toggles a skill selection', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<AutoSkillsList skills={[skill('handoff')]} selected={[]} onChange={onChange} />)

    await user.click(screen.getByRole('switch', { name: 'Auto-load HANDOFF' }))

    expect(onChange).toHaveBeenCalledWith(['handoff'])
  })
})

describe('AutoSkillsList — global vs project sections', () => {
  it('separates global skills from project skills with a divider and headings', () => {
    render(
      <AutoSkillsList
        skills={[skill('handoff', undefined, 'selected'), skill('openfox-release', undefined, 'project-openfox')]}
        selected={[]}
        onChange={vi.fn()}
      />,
    )

    expect(screen.getByText('Global')).toBeTruthy()
    expect(screen.getByText('Project')).toBeTruthy()
    expect(screen.getByText('HANDOFF')).toBeTruthy()
    expect(screen.getByText('OPENFOX-RELEASE')).toBeTruthy()
  })

  it('omits section headings when only global skills exist', () => {
    render(<AutoSkillsList skills={[skill('handoff')]} selected={[]} onChange={vi.fn()} />)

    expect(screen.queryByText('Global')).toBeNull()
    expect(screen.queryByText('Project')).toBeNull()
  })
})

describe('AutoSkillsList — skill viewer', () => {
  it('opens a read-only view of the skill prompt from the eye button', async () => {
    const user = userEvent.setup()
    const { skillResource } = await import('../../lib/resources')
    const spy = vi.spyOn(skillResource, 'refresh').mockResolvedValue({
      metadata: { id: 'handoff', name: 'HANDOFF', description: 'handoff desc', version: '1.0.0' },
      prompt: 'Handoff prompt body',
    })
    render(<AutoSkillsList skills={[skill('handoff')]} selected={[]} onChange={vi.fn()} workdir="/repo" />)

    await user.click(screen.getByRole('button', { name: 'View HANDOFF' }))

    await screen.findByDisplayValue('Handoff prompt body')
    expect(spy).toHaveBeenCalledWith('handoff', '/repo')
    spy.mockRestore()
  })
})
