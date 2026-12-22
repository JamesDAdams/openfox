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
  { name: 'read_file', actions: [] },
  { name: 'mcp_jira_search', actions: [], isMcp: true, mcpServer: 'jira' },
  { name: 'mcp_jira_create', actions: [], isMcp: true, mcpServer: 'jira' },
  { name: 'mcp_figma_get', actions: [], isMcp: true, mcpServer: 'figma' },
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

    expect(screen.getByText('mcp_jira_search')).toBeTruthy()
    expect(screen.getByText('mcp_figma_get')).toBeTruthy()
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

    expect(screen.getByText('mcp_jira_search')).toBeTruthy()
  })

  it('filters MCP tools with the search input', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole('tab', { name: 'MCP' }))
    await user.click(screen.getByRole('radio', { name: /Partiel|Partial/i }))
    await user.type(screen.getByPlaceholderText(/Search MCP tools/), 'figma')

    expect(screen.getByText('mcp_figma_get')).toBeTruthy()
    expect(screen.queryByText('mcp_jira_search')).toBeNull()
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
