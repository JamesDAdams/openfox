// @vitest-environment happy-dom
import { describe, expect, it, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { AgentForm } from './AgentForm'

vi.mock('../../shared/ModelPicker', () => ({
  ModelPicker: () => <div data-testid="model-picker" />,
}))

const availableTools = [
  {
    name: 'read_file',
    description: 'Read the full contents of a file from disk without truncation.',
    estimatedTokens: 85,
    actions: [],
  },
  { name: 'write_file', description: 'Write content to a file.', actions: [] },
  { name: 'mcp_jira_search', actions: [], isMcp: true, mcpServer: 'jira' },
  { name: 'mcp_jira_create', actions: [], isMcp: true, mcpServer: 'jira' },
  { name: 'mcp_figma_get', actions: [], isMcp: true, mcpServer: 'figma' },
]

const mcpServers = [
  {
    name: 'jira',
    status: 'connected',
    tools: [
      { name: 'search', enabled: true, estimatedTokens: 1 },
      { name: 'create', enabled: true, estimatedTokens: 1 },
    ],
    estimatedTokens: 2,
    config: { transport: 'stdio' },
  },
  {
    name: 'figma',
    status: 'connected',
    tools: [],
    estimatedTokens: 0,
    config: { transport: 'http' },
  },
]

function renderForm(overrides: Partial<React.ComponentProps<typeof AgentForm>> = {}) {
  const onToolsChange = vi.fn()
  function Wrapper() {
    const [tools, setTools] = useState(overrides.formTools ?? [])
    return (
      <AgentForm
        formName="Test"
        formId="test"
        formDescription=""
        formSubagent={false}
        formTools={tools}
        formColor="#6b7280"
        formModel={undefined}
        formPrompt="Prompt"
        formError=""
        isReadOnly={false}
        availableTools={availableTools}
        mcpServers={mcpServers}
        providers={[]}
        onNameChange={vi.fn()}
        onIdChange={vi.fn()}
        onDescriptionChange={vi.fn()}
        onSubagentChange={vi.fn()}
        onToolsChange={(next) => {
          onToolsChange(next)
          setTools(next)
        }}
        onColorChange={vi.fn()}
        onModelChange={vi.fn()}
        onPromptChange={vi.fn()}
        {...overrides}
      />
    )
  }
  render(<Wrapper />)
  return { onToolsChange }
}

afterEach(cleanup)

describe('AgentForm MCP tools', () => {
  it('switches to Partial mode without crashing and lists MCP tools', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole('tab', { name: 'MCP' }))
    await user.click(screen.getByRole('radio', { name: /Partiel|Partial/i }))
    await user.click(screen.getByText('jira'))
    await user.click(screen.getByText('figma'))

    expect(screen.getByText('search')).toBeTruthy()
  })

  it('starts Partial with every MCP tool unchecked', async () => {
    const user = userEvent.setup()
    const { onToolsChange } = renderForm()

    await user.click(screen.getByRole('tab', { name: 'MCP' }))
    await user.click(screen.getByRole('radio', { name: /Partiel|Partial/i }))

    expect(onToolsChange).toHaveBeenLastCalledWith([])
    expect((screen.getByRole('radio', { name: /Partiel|Partial/i }) as HTMLInputElement).checked).toBe(true)
  })

  it('toggles back and forth between All and Partial mode', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole('tab', { name: 'MCP' }))
    await user.click(screen.getByRole('radio', { name: /Partiel|Partial/i }))
    await user.click(screen.getByText('jira'))
    await user.click(screen.getByRole('radio', { name: /Tous|All/i }))
    await user.click(screen.getByRole('radio', { name: /Partiel|Partial/i }))
    await user.click(screen.getByText('jira'))

    expect(screen.getByText('search')).toBeTruthy()
  })

  it('filters MCP servers with the search input and keeps servers without tools', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole('tab', { name: 'MCP' }))
    await user.click(screen.getByRole('radio', { name: /Partiel|Partial/i }))
    await user.type(screen.getByPlaceholderText(/Search MCP tools/), 'figma')

    expect(screen.getByText('figma')).toBeTruthy()
    expect(screen.queryByText('jira')).toBeNull()
  })
})

describe('AgentForm prompt', () => {
  it('renders the prompt textarea without a fixed height', () => {
    renderForm({ formPrompt: 'line1\nline2' })
    const textarea = screen.getByDisplayValue(/line1/)
    expect(textarea.className).not.toMatch(/(^|\s)h-80(\s|$)/)
    expect(textarea.className).toContain('resize-none')
  })
})

describe('AgentForm Tools tab', () => {
  it('moves tools into their own tab with full descriptions and toggles', async () => {
    const user = userEvent.setup()
    const { onToolsChange } = renderForm({ formTools: ['read_file'] })

    expect(screen.queryByText('read_file')).toBeNull()

    await user.click(screen.getByRole('tab', { name: /Tools|Outils/i }))
    const desc = screen.getByText('Read the full contents of a file from disk without truncation.')
    expect(desc.className).not.toContain('truncate')
    expect(desc.className).toContain('whitespace-pre-wrap')
    expect(screen.getByText(/85\s+tokens/)).toBeTruthy()

    const readToggle = screen.getByRole('switch', { name: 'read_file' })
    const writeToggle = screen.getByRole('switch', { name: 'write_file' })
    expect(readToggle.getAttribute('aria-checked')).toBe('true')
    expect(writeToggle.getAttribute('aria-checked')).toBe('false')

    await user.click(writeToggle)
    expect(onToolsChange).toHaveBeenLastCalledWith(['read_file', 'write_file'])

    await user.type(screen.getByRole('searchbox'), 'write')
    expect(screen.getByText('write_file')).toBeTruthy()
    expect(screen.queryByText('read_file')).toBeNull()
  })

  it('shows plugin tools granted through defaultAgents as on and locked', async () => {
    const user = userEvent.setup()
    const { onToolsChange } = renderForm({
      formId: 'builder',
      availableTools: [
        { name: 'read_file', actions: [] },
        { name: 'git_mr_status', description: 'MR status', actions: [], defaultAgents: ['builder'] },
      ],
    })

    await user.click(screen.getByRole('tab', { name: /Tools|Outils/i }))
    const autoToggle = screen.getByRole('switch', { name: 'git_mr_status' })
    expect(autoToggle.getAttribute('aria-checked')).toBe('true')
    expect(autoToggle.className).toContain('cursor-not-allowed')
    expect(screen.getByText(/auto/i)).toBeTruthy()

    await user.click(autoToggle)
    expect(onToolsChange).not.toHaveBeenCalled()
  })

  it('keeps a defaultAgents tool off for an agent it does not target', async () => {
    const user = userEvent.setup()
    renderForm({
      formId: 'custom',
      availableTools: [{ name: 'git_mr_status', actions: [], defaultAgents: ['builder'] }],
    })

    await user.click(screen.getByRole('tab', { name: /Tools|Outils/i }))
    expect(screen.getByRole('switch', { name: 'git_mr_status' }).getAttribute('aria-checked')).toBe('false')
  })
})
