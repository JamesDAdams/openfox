// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Message } from '@shared/types.js'
import { ScriptRunContainer } from './ScriptRunContainer'

afterEach(cleanup)

const messages: Message[] = [
  {
    id: 'm1',
    role: 'user',
    content: 'Running script `jira-get-issue`:\n```\npython3 .openfox/tools/jira_get_issue.py\n```',
    timestamp: new Date(1_700_000_000_000).toISOString(),
    isSystemGenerated: true,
    messageKind: 'auto-prompt',
    metadata: { type: 'script', name: 'Jira — get issue', color: '#22c55e', scriptRunId: 'run-1' },
  },
  {
    id: 'm2',
    role: 'user',
    content: 'Exit code: 0\n```\nHUB-5860\n```',
    timestamp: new Date(1_700_000_001_000).toISOString(),
    isSystemGenerated: true,
    messageKind: 'correction',
    metadata: { type: 'script', name: 'Jira — get issue', color: '#22c55e', scriptRunId: 'run-1' },
  },
]

describe('ScriptRunContainer', () => {
  it('renders the script name in the header', () => {
    render(<ScriptRunContainer scriptName="Jira — get issue" messages={messages} />)
    expect(screen.getByTestId('script-run-header')).toHaveTextContent('Jira — get issue')
  })

  it('renders the command and the output in one card', () => {
    render(<ScriptRunContainer scriptName="Jira — get issue" messages={messages} />)
    expect(screen.getByText('python3 .openfox/tools/jira_get_issue.py')).toBeInTheDocument()
    expect(screen.getByText('HUB-5860')).toBeInTheDocument()
  })
})
