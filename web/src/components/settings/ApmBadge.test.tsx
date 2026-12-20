// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SkillListItem } from './SkillListItem'
import { AgentListItem } from './agents/AgentListItem'
import { McpServerCard } from './McpServerCard'
import { SkillFolder } from './SkillFolder'
import { ApmBadge } from './ApmBadge'

afterEach(cleanup)

const noop = vi.fn()

const skill = {
  id: 'review',
  name: 'Review',
  description: 'Code review',
  version: '1.0.0',
  enabled: true,
  source: 'global-shared' as const,
  path: '/home/.claude/skills/review/SKILL.md',
  legacy: false,
  readOnly: false,
  warnings: [],
}

const agent = {
  id: 'auditor',
  name: 'Auditor',
  description: 'Audits code',
  subagent: true,
  allowedTools: ['read_file'],
}

describe('APM origin badge', () => {
  it('marks skills deployed by APM', () => {
    render(
      <SkillListItem
        skill={{ ...skill, apm: true }}
        isBuiltIn={false}
        isConfirmingDelete={false}
        onView={noop}
        onDuplicate={noop}
        onToggle={noop}
      />,
    )
    expect(screen.getByTitle('Installed with APM')).toBeTruthy()
  })

  it('does not mark skills not deployed by APM', () => {
    render(
      <SkillListItem
        skill={skill}
        isBuiltIn={false}
        isConfirmingDelete={false}
        onView={noop}
        onDuplicate={noop}
        onToggle={noop}
      />,
    )
    expect(screen.queryByTitle('Installed with APM')).toBeNull()
  })

  it('marks agents deployed by APM', () => {
    render(
      <AgentListItem
        agent={{ ...agent, apm: true }}
        isBuiltIn={false}
        isConfirmingDelete={false}
        onView={noop}
        onDuplicate={noop}
      />,
    )
    render(<ApmBadge />)
    expect(screen.getAllByTitle('Installed with APM').length).toBeGreaterThanOrEqual(2)
  })

  it('marks MCP servers deployed by APM', () => {
    render(
      <McpServerCard
        server={{
          name: 'docs',
          status: 'connected',
          tools: [],
          estimatedTokens: 0,
          source: 'apm',
          config: { transport: 'http', url: 'https://mcp.example.com/mcp' },
        }}
        expanded={false}
        onToggleExpand={noop}
        serverToggleEnabled
        onServerToggle={noop}
        tools={[]}
        onToolToggle={noop}
        statusDot="●"
        statusColor="text-accent-primary"
      />,
    )
    expect(screen.getByTitle('Installed with APM')).toBeTruthy()
  })

  it('marks a skill folder whose skills all come from APM', () => {
    render(
      <SkillFolder
        group="gtec"
        count={7}
        totalTokens={6800}
        allEnabled={false}
        apm={true}
        onToggleAll={noop}
        onToggleExpand={noop}
        expanded={false}
      >
        <div />
      </SkillFolder>,
    )
    expect(screen.getByTitle('Installed with APM')).toBeTruthy()
  })

  it('does not mark a mixed skill folder', () => {
    render(
      <SkillFolder
        group="mixed"
        count={2}
        totalTokens={100}
        allEnabled={false}
        onToggleAll={noop}
        onToggleExpand={noop}
        expanded={false}
      >
        <div />
      </SkillFolder>,
    )
    expect(screen.queryByTitle('Installed with APM')).toBeNull()
  })
})
