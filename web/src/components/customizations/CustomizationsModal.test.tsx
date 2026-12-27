/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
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
    instructionsResource.write([{ path: '/tmp/proj/AGENTS.md', source: 'agents-md', content: '# Rules' }], '/tmp/proj')
    agentToolsResource.write(
      [
        {
          name: 'read_file',
          description: 'Read a file',
          actions: [],
          alwaysAllowed: true,
          topLevelOnly: false,
          isMcp: false,
        },
        {
          name: 'alpha_search',
          description: 'Search the alpha index',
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

  it('shows the Tools page with MCP group, built-in tools and their full descriptions', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="tools" />)
    expect(screen.getByText('read_file')).toBeTruthy()
    expect(screen.getByText('search')).toBeTruthy()
    const readDesc = screen.getByText('Read a file')
    const mcpDesc = screen.getByText('Search the alpha index')
    expect(readDesc.className).not.toContain('truncate')
    expect(readDesc.className).toContain('whitespace-pre-wrap')
    expect(mcpDesc.className).not.toContain('truncate')
    expect(mcpDesc.className).toContain('whitespace-pre-wrap')
  })

  it('shows plugin-provided skills in Customizations → Skills as read-only', () => {
    skillsResource.write(
      {
        defaults: [],
        userItems: [],
        projectItems: [],
        items: [
          {
            id: 'plugin-skill',
            name: 'Plugin Skill',
            description: 'Provided by a plugin',
            version: '1.0.0',
            enabled: true,
            estimatedTokens: 30,
            source: 'plugin',
            path: null,
            legacy: false,
            readOnly: true,
            warnings: [],
          },
        ],
        projectGroups: [],
        selectedDirectory: null,
        diagnostics: [],
      },
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="skills" />)
    expect(screen.getByText('Plugin Skill')).toBeTruthy()
    expect(screen.getByText('Provided by a plugin')).toBeTruthy()
    expect(screen.getByText(/30\s+tokens/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Edit Plugin Skill/i })).toBeNull()
  })

  it('opens a skill with the eye button like the global skills settings', async () => {
    skillsResource.write(
      {
        defaults: [],
        userItems: [
          {
            id: 'u1',
            name: 'user-skill',
            description: '',
            version: '1.0.0',
            enabled: true,
            source: 'global-openfox',
            path: '/home/.openfox/skills/u1/SKILL.md',
            legacy: false,
            readOnly: false,
            warnings: [],
          },
        ],
        projectItems: [],
        items: [],
        projectGroups: [],
        selectedDirectory: null,
        diagnostics: [],
      },
      '/tmp/proj',
    )
    authFetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/api/skills/u1')) {
        return {
          ok: true,
          json: async () => ({
            metadata: { id: 'u1', name: 'user-skill', description: '', version: '1' },
            prompt: 'Do it',
          }),
        }
      }
      return { ok: true, json: async () => ({}) }
    })
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="skills" />)
    fireEvent.click(screen.getByLabelText('View user-skill'))
    await waitFor(() => expect(screen.getByDisplayValue('Do it')).toBeTruthy())
  })

  it('edits a user skill prompt from the skills page', async () => {
    skillsResource.write(
      {
        defaults: [],
        userItems: [
          {
            id: 'u1',
            name: 'user-skill',
            description: '',
            version: '1.0.0',
            enabled: true,
            source: 'global-openfox',
            path: '/home/.openfox/skills/u1/SKILL.md',
            legacy: false,
            readOnly: false,
            warnings: [],
          },
        ],
        projectItems: [],
        items: [],
        projectGroups: [],
        selectedDirectory: null,
        diagnostics: [],
      },
      '/tmp/proj',
    )
    authFetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/api/skills/u1')) {
        return {
          ok: true,
          json: async () => ({
            metadata: { id: 'u1', name: 'user-skill', description: 'Skill desc', version: '2.1.0' },
            prompt: 'Old',
          }),
        }
      }
      return { ok: true, json: async () => ({}) }
    })
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="skills" />)
    fireEvent.click(screen.getByLabelText('Edit user-skill'))
    await waitFor(() => expect(screen.getByDisplayValue('Old')).toBeTruthy())
    expect(screen.getByDisplayValue('user-skill')).toBeTruthy()
    expect(screen.getByDisplayValue('u1')).toBeTruthy()
    expect(screen.getByDisplayValue('Skill desc')).toBeTruthy()
    expect(screen.getByDisplayValue('2.1.0')).toBeTruthy()
    fireEvent.change(screen.getByDisplayValue('Skill desc'), { target: { value: 'Updated desc' } })
    fireEvent.change(screen.getByDisplayValue('Old'), { target: { value: 'New prompt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        authFetchMock.mock.calls.some(([url, init]) => {
          const req = init as RequestInit | undefined
          if (!url.includes('/api/skills/u1') || req?.method !== 'PUT') return false
          const body = JSON.parse(String(req.body)) as { metadata: { description: string }; prompt: string }
          return body.metadata.description === 'Updated desc' && body.prompt === 'New prompt'
        }),
      ).toBe(true),
    )
  })

  it('shows the APM badge and hides the edit pencil for APM-installed skills', () => {
    skillsResource.write(
      {
        defaults: [],
        userItems: [],
        projectItems: [
          {
            id: 'apm-skill',
            name: 'apm-skill',
            description: 'Installed via APM',
            version: '1.0.0',
            enabled: true,
            source: 'project-openfox',
            apm: true,
            path: '/tmp/proj/.openfox/skills/apm-skill/SKILL.md',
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
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="skills" />)
    expect(screen.getByText('apm-skill')).toBeTruthy()
    expect(screen.getByText('APM')).toBeTruthy()
    expect(screen.queryByLabelText('Edit apm-skill')).toBeNull()
  })

  it('shows estimated token counts for agents', () => {
    agentsResource.write(
      {
        defaults: [
          {
            id: 'builder',
            name: 'Builder',
            description: 'Builds things',
            subagent: false,
            allowedTools: ['read_file'],
            estimatedTokens: 120,
          },
        ],
        userItems: [],
        projectItems: [],
        modelOverrides: {},
      },
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="agents" />)
    expect(screen.getByText('Builder')).toBeTruthy()
    expect(screen.getByText(/120\s+tokens/)).toBeTruthy()
  })

  it('offers no edit button for built-in skills', () => {
    skillsResource.write(
      {
        defaults: [
          {
            id: 'b1',
            name: 'builtin-skill',
            description: '',
            version: '1.0.0',
            enabled: true,
            source: 'bundled',
            path: '/app/SKILL.md',
            legacy: false,
            readOnly: true,
            warnings: [],
          },
        ],
        userItems: [],
        projectItems: [],
        items: [],
        projectGroups: [],
        selectedDirectory: null,
        diagnostics: [],
      },
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="skills" />)
    expect(screen.queryByLabelText('Edit builtin-skill')).toBeNull()
    expect(screen.getByLabelText('View builtin-skill')).toBeTruthy()
  })

  it('views an instruction file with the eye button and edits it', async () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="instructions" />)
    fireEvent.click(screen.getByLabelText('View AGENTS.md'))
    expect(screen.getByDisplayValue('# Rules')).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    fireEvent.click(screen.getByLabelText('Edit AGENTS.md'))
    fireEvent.change(screen.getByDisplayValue('# Rules'), { target: { value: '# Rules 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        authFetchMock.mock.calls.some(
          ([url, init]) => url === '/api/instructions' && (init as RequestInit | undefined)?.method === 'PUT',
        ),
      ).toBe(true),
    )
  })

  it('shows the Agents page built-in agent', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="agents" />)
    expect(screen.getByText('Builder')).toBeTruthy()
  })

  it('shows the Agents page with the shared agent list (tools chips, actions)', () => {
    agentsResource.write(
      {
        defaults: [],
        userItems: [
          {
            id: 'custom-auditor',
            name: 'Auditor',
            description: 'Audits code',
            subagent: true,
            allowedTools: ['read_file'],
          },
        ],
        projectItems: [],
        modelOverrides: {},
      },
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="agents" />)
    expect(screen.getByText('Auditor')).toBeTruthy()
    expect(screen.getByText('custom-auditor')).toBeTruthy()
    expect(screen.getByText('read_file')).toBeTruthy()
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
