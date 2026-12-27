/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { CustomizationsModal } from './CustomizationsModal'
import { clearCache } from '../../lib/resourceCache'
import {
  projectMcpServersResource,
  skillsResource,
  agentsResource,
  instructionsResource,
  agentToolsResource,
  pluginRegistryResource,
} from '../../lib/resources'

const authFetchMock = vi.fn(async (_url: string, _options?: RequestInit) => ({ ok: true, json: async () => ({}) }))

vi.mock('../../lib/api', () => ({
  authFetch: (url: string, options?: RequestInit) => authFetchMock(url, options),
}))

vi.mock('../../hooks/usePlugins', () => ({
  usePlugins: () => ({
    plugins: [
      {
        id: 'openfox-demo',
        displayName: 'Demo',
        version: '1.0.0',
        enabled: true,
        loaded: true,
        apiVersion: 2,
        source: 'x',
        capabilities: [],
        contributions: {},
        removable: true,
      },
    ],
    contributions: {},
    loading: false,
    error: undefined,
    refresh: vi.fn(),
  }),
}))

describe('CustomizationsModal', () => {
  beforeEach(() => {
    clearCache()
    projectMcpServersResource.write(
      [
        {
          name: 'alpha',
          status: 'connected',
          tools: [],
          estimatedTokens: 0,
          config: { transport: 'stdio', command: 'npx' },
        },
        {
          name: 'beta',
          status: 'connected',
          tools: [],
          estimatedTokens: 0,
          config: { transport: 'http', url: 'https://x', oauth: true },
        },
      ],
      '/tmp/proj',
    )
    skillsResource.write(
      {
        defaults: [],
        userItems: [],
        projectItems: [
          {
            id: 's1',
            name: 'my-skill',
            description: '',
            version: '1.0.0',
            enabled: true,
            source: 'project-openfox',
            path: '/tmp/proj/.openfox/skills/s1/SKILL.md',
            legacy: false,
            readOnly: false,
            warnings: [],
          },
        ],
        items: [],
        projectGroups: [],
        selectedDirectory: null,
        diagnostics: [],
      },
      '/tmp/proj',
    )
    agentsResource.write(
      {
        defaults: [
          {
            id: 'builder',
            name: 'Builder',
            description: 'Builds things',
            subagent: false,
            allowedTools: [],
          },
        ],
        userItems: [],
        projectItems: [],
        modelOverrides: {},
      },
      '/tmp/proj',
    )
    instructionsResource.write([{ path: '/tmp/proj/AGENTS.md', source: 'agents-md' }], '/tmp/proj')
    agentToolsResource.write(
      [
        { name: 'read_file', actions: [], alwaysAllowed: true, topLevelOnly: false, isMcp: false },
        {
          name: 'alpha_search',
          actions: [],
          alwaysAllowed: false,
          topLevelOnly: false,
          isMcp: true,
          mcpServer: 'alpha',
        },
      ],
      '/tmp/proj',
    )
    pluginRegistryResource.write({
      plugins: [{ name: 'openfox-demo', displayName: 'Demo', description: 'Demo plugin', githubUrl: 'https://x' }],
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('renders the sidebar with the VS Code-like pages and counts', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" />)
    expect(screen.getByTestId('customizations-modal')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-browse')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-plugins')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-canvases')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-mcp')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-skills')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-instructions')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-agents')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-hooks')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-tools')).toBeTruthy()
    expect(screen.queryByTestId('customizations-tab-migrations')).toBeNull()
  })

  it('shows the MCP page with user servers and sign-in on OAuth servers', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    expect(screen.getByText('alpha')).toBeTruthy()
    expect(screen.getByText('beta')).toBeTruthy()
    expect(screen.getByText('Sign In')).toBeTruthy()
  })

  it('shows the Skills page grouped by workspace with the built-in list', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="skills" />)
    expect(screen.getByText('my-skill')).toBeTruthy()
    expect(screen.getByText('Workspace')).toBeTruthy()
    expect(screen.getByText('Built-in')).toBeTruthy()
  })

  it('shows the Agents page built-in agent', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="agents" />)
    expect(screen.getByText('Builder')).toBeTruthy()
  })

  it('shows the Instructions page with AGENTS.md file', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="instructions" />)
    expect(screen.getByText('AGENTS.md')).toBeTruthy()
  })

  it('shows the Tools page with MCP group and built-in tools', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="tools" />)
    expect(screen.getByText('read_file')).toBeTruthy()
    expect(screen.getByText('search')).toBeTruthy()
  })

  it('shows the placeholder empty state on Canvases and Hooks', () => {
    const { rerender } = render(
      <CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="canvases" />,
    )
    expect(screen.getByText('No canvases available yet.')).toBeTruthy()
    rerender(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="hooks" />)
    expect(screen.getByText('No hooks configured yet.')).toBeTruthy()
  })

  it('navigates between pages through the sidebar', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" />)
    fireEvent.click(screen.getByTestId('customizations-tab-tools'))
    expect(screen.getByTestId('customizations-tab-tools').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('read_file')).toBeTruthy()
  })
})
