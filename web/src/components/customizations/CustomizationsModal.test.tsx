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
  commandsResource,
  workflowsResource,
  scriptsResource,
} from '../../lib/resources'

const authFetchMock = vi.fn(async (_url: string, _options?: RequestInit) => ({ ok: true, json: async () => ({}) }))
vi.mock('../../lib/api', () => ({
  authFetch: (url: string, options?: RequestInit) => authFetchMock(url, options),
}))

const pluginContributions = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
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
    contributions: pluginContributions.current,
    loading: false,
    error: undefined,
    refresh: vi.fn(),
  }),
}))

describe('CustomizationsModal', () => {
  beforeEach(() => {
    clearCache()
    pluginContributions.current = {}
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
    expect(screen.getByTestId('customizations-tab-mcpSession')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-skills')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-instructions')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-agents')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-hooks')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-commands')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-workflows')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-scripts')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-tools')).toBeTruthy()
    expect(screen.queryByTestId('customizations-tab-migrations')).toBeNull()
  })

  it('groups commands by Workspace and User, tagging plugin commands', () => {
    commandsResource.write(
      {
        defaults: [],
        userItems: [{ id: 'git-status-all', name: 'Git Status All', pluginId: 'openfox-git' }],
        projectItems: [{ id: 'release', name: 'Release NPM' }],
      },
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="commands" />)
    expect(screen.getAllByText('Workspace').length).toBeGreaterThan(1)
    expect(screen.getByText('User')).toBeTruthy()
    expect(screen.getByText('Release NPM')).toBeTruthy()
    expect(screen.getByText('Git Status All')).toBeTruthy()
    expect(screen.getByText('Plugin')).toBeTruthy()
  })

  it('groups workflows by Workspace and User and shows the APM badge', () => {
    workflowsResource.write(
      {
        defaults: [],
        userItems: [
          {
            id: 'k8s-audit',
            name: 'Kubernetes Audit',
            description: 'Inspect pods',
            version: '1',
            scope: 'user',
            apm: true,
          },
        ],
        projectItems: [
          { id: 'local', name: 'Local Flow', description: 'Project flow', version: '1', scope: 'project' },
        ],
        activeWorkflowId: 'default',
      },
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="workflows" />)
    expect(screen.getByText('Local Flow')).toBeTruthy()
    expect(screen.getByText('Kubernetes Audit')).toBeTruthy()
    expect(screen.getAllByText('APM').length).toBeGreaterThan(1)
  })

  it('groups scripts by Workspace and User', () => {
    scriptsResource.write(
      {
        defaults: [],
        userItems: [{ id: 'jira-setup', name: 'Jira Setup', description: 'Sets up Jira' }],
        projectItems: [{ id: 'build', name: 'Build', description: 'Builds the app' }],
      },
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="scripts" />)
    expect(screen.getByText('Build')).toBeTruthy()
    expect(screen.getByText('Jira Setup')).toBeTruthy()
  })

  it('has two MCP tabs: project config and current conversation', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    expect(screen.getByTestId('customizations-tab-mcp').textContent).toContain('MCP Servers (project)')
    expect(screen.getByTestId('customizations-tab-mcpSession').textContent).toContain('MCP Servers (conversation)')
  })

  it('shows the conversation MCP page with the current session servers', async () => {
    const { useSessionStore } = await import('../../stores/session')
    useSessionStore.setState({ currentSession: { id: 'session-1', workdir: '/tmp/proj' } } as never)
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcpSession" />)
    expect(screen.getByText('alpha')).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: 'alpha' }))
    await waitFor(() =>
      expect(authFetchMock.mock.calls.some(([url]) => url === '/api/sessions/session-1/mcp/overrides' && true)).toBe(
        true,
      ),
    )
  })

  it('shows the MCP page with user servers, their tools and tokens, and sign-in on OAuth servers', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    expect(screen.getByText('alpha')).toBeTruthy()
    expect(screen.getByText('beta')).toBeTruthy()
    fireEvent.click(screen.getByText('beta'))
    expect(screen.getByText('Authorize')).toBeTruthy()
  })

  it('shows the Skills page grouped by workspace with the built-in list', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="skills" />)
    expect(screen.getByText('my-skill')).toBeTruthy()
    expect(screen.getAllByText('Workspace').length).toBeGreaterThan(0)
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

  it('shows the Tools page with built-in tools expanded and MCP groups collapsed, with full descriptions', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="tools" />)
    expect(screen.getByText('read_file')).toBeTruthy()
    // MCP groups start collapsed: their tools are not rendered until the group is opened.
    expect(screen.queryByText('search')).toBeNull()
    fireEvent.click(screen.getByText('alpha'))
    expect(screen.getByText('search')).toBeTruthy()

    const readDesc = screen.getByText('Read a file')
    const mcpDesc = screen.getByText('Search the alpha index')
    expect(readDesc.className).not.toContain('truncate')
    expect(readDesc.className).toContain('whitespace-pre-wrap')
    expect(mcpDesc.className).not.toContain('truncate')
    expect(mcpDesc.className).toContain('whitespace-pre-wrap')
  })

  it('puts the Built-in tools group above the MCP groups', () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="tools" />)
    const builtIn = screen.getByText('Built-in')
    const mcp = screen.getByText('alpha')
    expect(builtIn.compareDocumentPosition(mcp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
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
    expect(screen.getAllByText('apm-skill').length).toBeGreaterThan(0)
    // Both the sidebar tab and the skill badge carry the APM label.
    expect(screen.getAllByText('APM').length).toBeGreaterThan(0)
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

  it('groups skills sharing a group in one foldable folder with its count and tokens', () => {
    skillsResource.write(
      {
        defaults: [],
        userItems: [
          {
            id: 'gtec-a',
            name: 'GTEC A',
            description: '',
            version: '1.0.0',
            enabled: true,
            source: 'global-openfox',
            group: 'gtec',
            apm: true,
            estimatedTokens: 1000,
            path: '/home/.openfox/skills/gtec-a/SKILL.md',
            legacy: false,
            readOnly: false,
            warnings: [],
          },
          {
            id: 'gtec-b',
            name: 'GTEC B',
            description: '',
            version: '1.0.0',
            enabled: true,
            source: 'global-openfox',
            group: 'gtec',
            apm: true,
            estimatedTokens: 500,
            path: '/home/.openfox/skills/gtec-b/SKILL.md',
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
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="skills" />)

    expect(screen.getByText('gtec')).toBeTruthy()
    expect(screen.getByText('(2 skills)')).toBeTruthy()
    expect(screen.getByText('~1.5K tokens')).toBeTruthy()
    expect(screen.queryByText('GTEC A')).toBeNull()
    fireEvent.click(screen.getByText('gtec'))
    expect(screen.getByText('GTEC A')).toBeTruthy()
    expect(screen.getByText('GTEC B')).toBeTruthy()
  })

  it('shows MCP tool count, total tokens and per-tool tokens on the card', () => {
    projectMcpServersResource.write(
      [
        {
          name: 'alpha',
          status: 'connected',
          tools: [
            { name: 'alpha_search', description: 'Search it', enabled: true, estimatedTokens: 100 },
            { name: 'alpha_read', description: 'Read it', enabled: true, estimatedTokens: 200 },
          ],
          estimatedTokens: 300,
          config: { transport: 'stdio', command: 'npx' },
        },
      ],
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)

    expect(screen.getByText('(2/2 tools)')).toBeTruthy()
    expect(screen.getByText('~300 tokens')).toBeTruthy()
    fireEvent.click(screen.getByText('alpha'))
    expect(screen.getByText('search')).toBeTruthy()
    expect(screen.getByText('~100')).toBeTruthy()
  })

  it('reloads a single MCP server from its reload button', async () => {
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    const before = authFetchMock.mock.calls.length
    fireEvent.click(screen.getByLabelText('Reload alpha'))
    await waitFor(() =>
      expect(authFetchMock.mock.calls.slice(before).some(([url]) => url === '/api/mcp/servers/alpha/reload')).toBe(
        true,
      ),
    )
    const reloadCall = authFetchMock.mock.calls.find(([url]) => url === '/api/mcp/servers/alpha/reload')
    expect((reloadCall?.[1] as RequestInit | undefined)?.method).toBe('POST')
  })

  it('flips the MCP server toggle immediately and persists the project override', () => {
    // The save never resolves: the UI must still show the toggle moved right away.
    authFetchMock.mockImplementation(async (_url: string, options?: RequestInit) =>
      options?.method === 'POST' ? new Promise(() => {}) : { ok: true, json: async () => ({}) },
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)

    const serverToggle = screen.getByRole('switch', { name: 'alpha' })
    expect(serverToggle.getAttribute('aria-checked')).toBe('true')

    fireEvent.click(serverToggle)

    expect(screen.getByRole('switch', { name: 'alpha' }).getAttribute('aria-checked')).toBe('false')
    // The server stays listed (disabled), it is not filtered out.
    expect(screen.getByText('alpha')).toBeTruthy()
    // Saved through the project workspace config, like the project settings modal.
    expect(authFetchMock).toHaveBeenCalledWith(
      `/api/workspace/config?workdir=${encodeURIComponent('/tmp/proj')}`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ mcpOverrides: { alpha: { disabled: true } } }),
      }),
    )
  })

  it('flips an MCP tool toggle immediately, and rolls back if the request fails', async () => {
    const alpha = {
      name: 'alpha',
      status: 'connected',
      tools: [{ name: 'alpha_search', description: 'Search it', enabled: true, estimatedTokens: 100 }],
      estimatedTokens: 100,
      config: { transport: 'stdio' as const, command: 'npx' },
    }
    projectMcpServersResource.write([alpha], '/tmp/proj')
    authFetchMock.mockImplementation(async (url: string, options?: RequestInit) => {
      if (options?.method === 'POST') return { ok: false, json: async () => ({ error: 'boom' }) }
      if (String(url).startsWith('/api/mcp/servers')) return { ok: true, json: async () => ({ servers: [alpha] }) }
      return { ok: true, json: async () => ({ config: null }) }
    })
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    fireEvent.click(screen.getByText('alpha'))

    const toolToggle = screen.getByRole('switch', { name: 'alpha_search' })
    expect(toolToggle.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(toolToggle)

    // Optimistic: already off.
    expect(screen.getByRole('switch', { name: 'alpha_search' }).getAttribute('aria-checked')).toBe('false')
    // A failed save rolls the project override back to on.
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'alpha_search' }).getAttribute('aria-checked')).toBe('true'),
    )
  })

  it('flips the "all tools" switch immediately too', () => {
    projectMcpServersResource.write(
      [
        {
          name: 'alpha',
          status: 'connected',
          tools: [
            { name: 'alpha_search', description: 'Search it', enabled: true, estimatedTokens: 100 },
            { name: 'alpha_read', description: 'Read it', enabled: true, estimatedTokens: 200 },
          ],
          estimatedTokens: 300,
          config: { transport: 'stdio', command: 'npx' },
        },
      ],
      '/tmp/proj',
    )
    authFetchMock.mockImplementation(async (_url: string, options?: RequestInit) =>
      options?.method === 'POST' ? new Promise(() => {}) : { ok: true, json: async () => ({}) },
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    fireEvent.click(screen.getByText('alpha'))

    fireEvent.click(screen.getByRole('switch', { name: /Toggle all tools of alpha/i }))

    expect(screen.getByRole('switch', { name: 'alpha_search' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('switch', { name: 'alpha_read' }).getAttribute('aria-checked')).toBe('false')
  })

  it('shows registry plugin descriptions in full instead of truncating them', () => {
    pluginRegistryResource.write({
      plugins: [
        {
          name: 'openfox-demo',
          displayName: 'Demo',
          description: 'A very long plugin description that must not be cut off by an ellipsis in the browse list',
          githubUrl: 'https://x',
        },
      ],
    })
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="browse" />)
    const desc = screen.getByText(
      'A very long plugin description that must not be cut off by an ellipsis in the browse list',
    )
    expect(desc.className).not.toContain('truncate')
    expect(desc.className).toContain('whitespace-pre-wrap')
  })

  it('adds an MCP server for the project from the Workspace group', async () => {
    const before = authFetchMock.mock.calls.length
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    fireEvent.click(screen.getAllByLabelText('Add MCP server')[0]!)
    fireEvent.change(screen.getByPlaceholderText('e.g. filesystem'), { target: { value: 'mine' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. npx'), { target: { value: 'npx' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => {
      const call = authFetchMock.mock.calls.slice(before).find(([url]) => url === '/api/mcp/servers')
      expect(call).toBeDefined()
    })
    const call = authFetchMock.mock.calls.slice(before).find(([url]) => url === '/api/mcp/servers')!
    const body = JSON.parse(String((call[1] as RequestInit).body)) as Record<string, unknown>
    expect((call[1] as RequestInit).method).toBe('POST')
    expect(body).toMatchObject({ name: 'mine', command: 'npx', workdir: '/tmp/proj' })
  })

  it('edits an APM server: environment values only, saved as an APM override', async () => {
    authFetchMock.mockReset()
    authFetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
    projectMcpServersResource.write(
      [
        {
          name: 'figma',
          status: 'error',
          source: 'apm',
          projectWorkdir: '/tmp/proj',
          tools: [],
          estimatedTokens: 0,
          config: {
            transport: 'stdio',
            command: 'npx',
            args: ['-y', 'figma-mcp'],
            env: { TOKEN: '${TOKEN}' },
          },
        },
      ],
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    fireEvent.click(screen.getByLabelText('Edit figma'))

    expect(screen.getByDisplayValue('npx')).toHaveProperty('readOnly', true)
    const tokenValue = screen.getByLabelText(/Environment variables value 1/) as HTMLInputElement
    fireEvent.change(tokenValue, { target: { value: 'abc123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(authFetchMock.mock.calls.some(([url]) => String(url) === '/api/apm/mcp-config')).toBe(true),
    )
    const call = authFetchMock.mock.calls.find(([url]) => String(url) === '/api/apm/mcp-config')!
    const body = JSON.parse(String((call[1] as RequestInit).body)) as Record<string, unknown>
    expect(body).toMatchObject({ scope: 'project', kind: 'mcp', id: 'figma', workdir: '/tmp/proj' })
    expect((body.config as Record<string, unknown>)['env']).toEqual({ TOKEN: 'abc123' })
  })

  it('offers OAuth sign-in on an http server even when the config does not enable oauth', () => {
    projectMcpServersResource.write(
      [
        {
          name: 'figma',
          status: 'error',
          source: 'apm',
          projectWorkdir: '/tmp/proj',
          tools: [],
          estimatedTokens: 0,
          config: { transport: 'http', url: 'https://mcp.figma.com/mcp' },
        },
      ],
      '/tmp/proj',
    )
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    fireEvent.click(screen.getByText('figma'))
    expect(screen.getByText('Authorize')).toBeTruthy()
  })

  it('shows the project name next to the Customizations title', async () => {
    const { projectsResource } = await import('../../lib/resources')
    projectsResource.write({
      projects: [
        {
          id: 'p1',
          name: 'GpatFlutter',
          workdir: '/tmp/proj',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    })
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    expect(screen.getByTestId('customizations-project-name').textContent).toBe('GpatFlutter')
  })

  it('exposes the project tabs (Workspace, Default Danger Level, APM, plugin tabs)', () => {
    pluginContributions.current = {
      settingsTabs: [
        {
          id: 'multirepo-project',
          pluginId: 'openfox-multi-repo',
          scope: 'project',
          label: { en: 'Multi-Repo', fr: 'Multi-Dépôts' },
          content: [],
        },
      ],
    }
    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="mcp" />)
    expect(screen.getByTestId('customizations-tab-workspace')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-dangerLevel')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-apm')).toBeTruthy()
    expect(screen.getByTestId('customizations-tab-plugin:openfox-multi-repo:multirepo-project')).toBeTruthy()
  })

  it('shows the whitelist paths + rejection message editor on the Default Danger Level page', async () => {
    const { projectsResource } = await import('../../lib/resources')
    projectsResource.write({
      projects: [
        {
          id: 'p1',
          name: 'GpatFlutter',
          workdir: '/tmp/proj',
          dangerLevel: 'whitelist_only',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    })
    pluginContributions.current = {
      dangerLevels: [
        {
          id: 'whitelist',
          pluginId: 'core',
          label: { en: 'Whitelist', fr: 'Liste blanche' },
          description: { en: 'Whitelist mode', fr: 'Mode liste blanche' },
        },
        {
          id: 'whitelist_only',
          pluginId: 'core',
          label: { en: 'Whitelist Only', fr: 'Liste blanche uniquement' },
          description: { en: 'Whitelist only mode', fr: 'Mode liste blanche uniquement' },
        },
      ],
    }
    authFetchMock.mockImplementation(async (url: string) => {
      if (url.startsWith('/api/whitelist')) {
        return { ok: true, json: async () => ({ paths: '/tmp/allowed', rejectionMessage: 'nope' }) }
      }
      return { ok: true, json: async () => ({}) }
    })

    render(<CustomizationsModal isOpen onClose={vi.fn()} workdir="/tmp/proj" initialPage="dangerLevel" />)

    // The selector offers the whitelist levels alongside Default/Normal/Dangerous.
    expect(screen.getByRole('button', { name: 'Whitelist Only' })).toBeTruthy()
    // The whitelist editor (paths + rejection message) is rendered for the core danger level.
    await waitFor(() => expect(screen.getByLabelText(/Whitelisted paths/)).toBeTruthy())
    expect(screen.getByLabelText(/Rejection message to AI/)).toBeTruthy()
  })
})
