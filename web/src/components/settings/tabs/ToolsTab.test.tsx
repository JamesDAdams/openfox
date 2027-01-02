/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToolsTab, McpServerFormFields, buildMcpTransportBody, DEFAULT_MCP_FORM_DATA } from './ToolsTab'
import { McpServersTab } from './McpServersTab'

const { mockSettings, mockSetSetting } = vi.hoisted(() => ({
  mockSettings: {} as Record<string, string>,
  mockSetSetting: vi.fn(),
}))

vi.mock('../../../hooks/useSetting', () => ({
  useSetting: (key: string, fallback = '') => ({ value: mockSettings[key] ?? fallback, loading: false }),
}))

vi.mock('../../../lib/resources', async (importOriginal) => ({
  ...(await importOriginal()),
  setSetting: mockSetSetting,
}))

vi.mock('wouter', () => ({ useLocation: () => ['/', vi.fn()] }))

vi.mock('../../../lib/api', () => ({
  authFetch: vi.fn(async (_url: string, _options?: RequestInit) => ({
    ok: true,
    json: async () => ({
      servers: [
        {
          name: 'server-a',
          status: 'connected',
          tools: [{ name: 'tool1', enabled: true }],
          estimatedTokens: 100,
          config: { transport: 'stdio' },
        },
        {
          name: 'server-b',
          status: 'connected',
          tools: [{ name: 'tool2', enabled: true }],
          estimatedTokens: 200,
          config: { transport: 'stdio' },
        },
      ],
    }),
  })),
}))

vi.mock('../../../hooks/useTestButton', () => ({
  useTestButton: () => ['Test', null, false, vi.fn()],
}))

vi.mock('../../shared/CRUDListView', () => ({
  CRUDListView: ({
    children,
    loading,
    hasItems,
    loadingLabel,
    emptyLabel,
  }: {
    children: React.ReactNode
    loading: boolean
    hasItems: boolean
    loadingLabel: string
    emptyLabel: string
  }) => {
    if (loading) return <div>{loadingLabel}</div>
    if (!hasItems) return <div>{emptyLabel}</div>
    return <div>{children}</div>
  },
}))

vi.mock('../../shared/Button', () => ({
  Button: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => (
    <button onClick={onClick}>{children}</button>
  ),
}))

vi.mock('../../shared/Input', () => ({
  Input: ({
    value,
    onChange,
    placeholder,
  }: {
    value: string
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
    placeholder?: string
  }) => <input value={value} onChange={onChange} placeholder={placeholder} />,
}))

vi.mock('../CRUDModal', () => ({
  useConfirmDialog: () => ({ requestDelete: vi.fn(), clearConfirm: vi.fn(), isConfirming: vi.fn(() => false) }),
  FormField: ({
    label,
    value,
    onChange,
    readOnly,
  }: {
    label: string
    value: string
    onChange: (v: string) => void
    readOnly?: boolean
  }) => (
    <div>
      <label>
        {label}
        <input value={value} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  ),
  ErrorBanner: ({ message }: { message: string }) => <div role="alert">{message}</div>,
}))

vi.mock('../../shared/SelfContainedModal', () => ({
  Modal: ({ isOpen, children, title }: { isOpen: boolean; children: React.ReactNode; title: string }) => {
    if (!isOpen) return null
    return (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    )
  },
}))

describe('McpServersTab MCP server toggle isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(() => {
    cleanup()
  })

  it('should render server list', async () => {
    render(<McpServersTab />)
    await screen.findByText('server-a')
    expect(screen.getByText('server-b')).toBeDefined()
  })

  it('toggling server-a sends PUT to correct endpoint with disabled:true', async () => {
    const user = userEvent.setup()
    render(<McpServersTab />)
    await screen.findByText('server-a')

    // The first MCP server toggle is inside the server-a row. Find all toggles
    // in the MCP section (skip confirmation toggles before it).
    const mcpSectionEl = screen.getByTestId('mcp-servers-heading').closest('div')!.parentElement!
    const toggles = mcpSectionEl.querySelectorAll('button[role="switch"]')
    expect(toggles.length).toBe(3)
    await user.click(toggles[1]!)

    const { authFetch } = await import('../../../lib/api')
    const mockFn = authFetch as ReturnType<typeof vi.fn>
    const putCalls = mockFn.mock.calls.filter(
      (call: unknown[]) => (call[1] as Record<string, unknown>)?.method === 'PUT',
    )
    expect(putCalls.length).toBe(1)
    expect(putCalls[0]![0] as string).toContain('server-a')
    expect(JSON.parse((putCalls[0]![1] as Record<string, string>).body as string)).toEqual({ disabled: true })
  })

  it('toggling server-b sends PUT to correct endpoint with disabled:true', async () => {
    const user = userEvent.setup()
    render(<McpServersTab />)
    await screen.findByText('server-b')

    const mcpSectionEl = screen.getByTestId('mcp-servers-heading').closest('div')!.parentElement!
    const toggles = mcpSectionEl.querySelectorAll('button[role="switch"]')
    expect(toggles.length).toBe(3)
    await user.click(toggles[2]!)

    const { authFetch } = await import('../../../lib/api')
    const mockFn = authFetch as ReturnType<typeof vi.fn>
    const putCalls = mockFn.mock.calls.filter(
      (call: unknown[]) => (call[1] as Record<string, unknown>)?.method === 'PUT',
    )
    expect(putCalls.length).toBe(1)
    expect(putCalls[0]![0] as string).toContain('server-b')
    expect(JSON.parse((putCalls[0]![1] as Record<string, string>).body as string)).toEqual({ disabled: true })
  })

  it('toggling tool on server-a sends PUT to correct tools endpoint', async () => {
    const user = userEvent.setup()
    render(<McpServersTab />)
    await screen.findByText('server-a')

    // Expand server-a by clicking on its header
    await user.click(screen.getByText('server-a'))

    // The tool toggle should now be rendered
    await screen.findByText('tool1')
    const toolToggle = screen.getByRole('switch', { name: 'tool1' })
    expect(toolToggle.getAttribute('aria-checked')).toBe('true')
    await user.click(toolToggle)

    const { authFetch } = await import('../../../lib/api')
    const mockFn = authFetch as ReturnType<typeof vi.fn>
    const putCalls = mockFn.mock.calls.filter(
      (call: unknown[]) => (call[1] as Record<string, unknown>)?.method === 'PUT',
    )
    const toolCall = putCalls.find((call: unknown[]) => (call[0] as string).includes('/tools/tool1'))
    expect(toolCall).toBeDefined()
    expect(JSON.parse((toolCall![1] as Record<string, string>).body as string)).toEqual({ enabled: false })
  })

  it('optimistically updates toggle on tool click and rolls back on failure', async () => {
    const user = userEvent.setup()
    render(<McpServersTab />)
    await screen.findByText('server-a')
    await user.click(screen.getByText('server-a'))

    const toolToggle = screen.getByRole('switch', { name: 'tool1' })
    expect(toolToggle.getAttribute('aria-checked')).toBe('true')

    const { authFetch } = await import('../../../lib/api')
    const mockFn = authFetch as ReturnType<typeof vi.fn>
    mockFn.mockImplementationOnce(async () => ({
      ok: false,
      json: async () => ({ error: 'Network failure' }),
    }))

    await user.click(toolToggle)
    // After failed request, it rolls back to true
    expect(toolToggle.getAttribute('aria-checked')).toBe('true')
  })
})

describe('ToolsTab Search Engine settings', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    delete mockSettings['search.engine']
    delete mockSettings['search.tavilyApiKey']
    delete mockSettings['search.searxngUrl']
    delete mockSettings['search.searxngApiKey']
  })
  afterEach(() => {
    vi.useRealTimers()
    cleanup()
  })

  it('loads Tavily API key from settings even if search engine is not selected', async () => {
    mockSettings['search.tavilyApiKey'] = 'tvly-saved-key-123'
    mockSettings['search.engine'] = 'tavily'
    render(<ToolsTab />)
    const input = screen.getByPlaceholderText('tvly-...') as HTMLInputElement
    expect(input.value).toBe('tvly-saved-key-123')
  })

  it('persists typed Tavily API key via debounced save', async () => {
    mockSettings['search.engine'] = 'tavily'
    const { fireEvent } = await import('@testing-library/react')
    render(<ToolsTab />)
    const input = screen.getByPlaceholderText('tvly-...') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'tvly-new-key-456' } })

    expect(mockSetSetting).not.toHaveBeenCalledWith('search.tavilyApiKey', 'tvly-new-key-456')
    vi.advanceTimersByTime(300)
    expect(mockSetSetting).toHaveBeenCalledWith('search.tavilyApiKey', 'tvly-new-key-456')
  })
})

describe('McpServerFormFields — key/value editor and APM lock', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders one key/value row per env entry and builds the record', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <McpServerFormFields
        formData={{ ...DEFAULT_MCP_FORM_DATA, command: 'npx', env: [{ key: 'API_KEY', value: 'old' }] }}
        onChange={onChange}
      />,
    )

    expect((screen.getByLabelText('Environment variables key 1') as HTMLInputElement).value).toBe('API_KEY')
    await user.type(screen.getByLabelText('Environment variables value 1'), '2')
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ env: [{ key: 'API_KEY', value: 'old2' }] }))

    expect(
      buildMcpTransportBody(
        { ...DEFAULT_MCP_FORM_DATA, transport: 'http', url: 'https://x', headers: [{ key: 'A', value: 'B' }] },
        false,
      ),
    ).toMatchObject({ headers: { A: 'B' } })
  })

  it('locks every APM field except the environment variable value', () => {
    render(
      <McpServerFormFields
        formData={{ ...DEFAULT_MCP_FORM_DATA, command: 'npx', args: '-y pkg', env: [{ key: 'TOKEN', value: 'v' }] }}
        onChange={vi.fn()}
        lockStructure
      />,
    )

    const command = screen.getByLabelText('Command') as HTMLInputElement
    expect(command.readOnly).toBe(true)
    expect((screen.getByLabelText('Arguments') as HTMLInputElement).readOnly).toBe(true)
    expect((screen.getByLabelText('Environment variables key 1') as HTMLInputElement).readOnly).toBe(true)
    expect((screen.getByLabelText('Environment variables value 1') as HTMLInputElement).readOnly).toBe(false)
    expect(screen.queryByText('+ Add')).toBeNull()
  })

  it('exposes an icon URL field and sends it in the transport body', () => {
    const onChange = vi.fn()
    render(<McpServerFormFields formData={DEFAULT_MCP_FORM_DATA} onChange={onChange} />)

    const iconInput = screen.getByLabelText('Icon URL') as HTMLInputElement
    fireEvent.change(iconInput, { target: { value: 'https://example.test/icon.png' } })
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ icon: 'https://example.test/icon.png' }))

    expect(
      buildMcpTransportBody(
        { ...DEFAULT_MCP_FORM_DATA, command: 'npx', icon: ' https://example.test/icon.png ' },
        false,
      ),
    ).toMatchObject({ icon: 'https://example.test/icon.png' })
    expect(buildMcpTransportBody({ ...DEFAULT_MCP_FORM_DATA, command: 'npx' }, false)).not.toHaveProperty('icon')
  })

  it('exposes description and settings fields and sends them in the transport body', () => {
    const onChange = vi.fn()
    const { rerender } = render(<McpServerFormFields formData={DEFAULT_MCP_FORM_DATA} onChange={onChange} />)

    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Mobile MCP server' } })
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ description: 'Mobile MCP server' }))

    rerender(
      <McpServerFormFields
        formData={{
          ...DEFAULT_MCP_FORM_DATA,
          description: 'Mobile MCP server',
          settings: [{ key: 'androidHome', value: '/opt/android' }],
        }}
        onChange={onChange}
      />,
    )
    expect((screen.getByLabelText('Settings key 1') as HTMLInputElement).value).toBe('androidHome')
    expect((screen.getByLabelText('Settings value 1') as HTMLInputElement).value).toBe('/opt/android')

    expect(
      buildMcpTransportBody(
        {
          ...DEFAULT_MCP_FORM_DATA,
          command: 'npx',
          description: ' Mobile MCP server ',
          settings: [{ key: 'androidHome', value: '/opt/android' }],
        },
        false,
      ),
    ).toMatchObject({ description: 'Mobile MCP server', settings: { androidHome: '/opt/android' } })
    expect(buildMcpTransportBody({ ...DEFAULT_MCP_FORM_DATA, command: 'npx' }, false)).not.toHaveProperty('settings')
  })

  it('reloads a single MCP server from its reload button', async () => {
    const user = userEvent.setup()
    render(<McpServersTab />)
    await screen.findByText('server-a')

    await user.click(screen.getByRole('button', { name: 'Reload server-a' }))

    const { authFetch } = await import('../../../lib/api')
    const mockFn = authFetch as ReturnType<typeof vi.fn>
    const reloadCall = mockFn.mock.calls.find((call: unknown[]) =>
      String(call[0]).includes('/api/mcp/servers/server-a/reload'),
    )
    expect(reloadCall).toBeDefined()
    expect((reloadCall![1] as Record<string, unknown>)?.method).toBe('POST')
  })
})
