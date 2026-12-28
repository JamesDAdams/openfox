// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockAuthFetch = vi.fn()
vi.mock('../../lib/api', () => ({
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}))

vi.mock('../../hooks/useT', () => ({
  useT: () => (s: Record<string, string> | string) => (typeof s === 'string' ? s : (s['en'] ?? '')),
}))

import { McpServerEditModal } from './McpServerEditModal'
import type { McpServerInfo } from '../../lib/resources'

const apmServer: McpServerInfo = {
  name: 'figma',
  status: 'error',
  source: 'apm',
  projectWorkdir: '/proj',
  tools: [],
  estimatedTokens: 0,
  config: {
    transport: 'stdio',
    command: 'npx',
    args: ['-y', 'figma-mcp'],
    env: { TOKEN: '${TOKEN}' },
  },
}

const userServer: McpServerInfo = {
  name: 'mine',
  status: 'connected',
  tools: [],
  estimatedTokens: 0,
  config: { transport: 'stdio', command: 'npx' },
}

beforeEach(() => {
  mockAuthFetch.mockReset()
  mockAuthFetch.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
})

afterEach(cleanup)

describe('McpServerEditModal', () => {
  it('locks structure for an APM server and saves only env values as an APM override', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    render(<McpServerEditModal server={apmServer} onClose={vi.fn()} onSaved={onSaved} />)

    // Structure read-only: command, url, transport cannot be edited.
    const command = screen.getByDisplayValue('npx') as HTMLInputElement
    expect(command).toHaveProperty('readOnly', true)
    expect(screen.queryByText('+ Add')).toBeNull()
    expect(screen.getByText(/APM package/)).toBeTruthy()

    const tokenValue = screen.getByLabelText(/value 1/) as HTMLInputElement
    await user.clear(tokenValue)
    await user.type(tokenValue, 'abc')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(mockAuthFetch).toHaveBeenCalled())
    const [url, init] = mockAuthFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/apm/mcp-config')
    const body = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(body).toMatchObject({ scope: 'project', kind: 'mcp', id: 'figma', workdir: '/proj' })
    expect((body['config'] as Record<string, unknown>)['env']).toEqual({ TOKEN: 'abc' })
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('puts a user server in the project file and lets its structure be edited', async () => {
    const user = userEvent.setup()
    render(<McpServerEditModal server={userServer} workdir={undefined} onClose={vi.fn()} onSaved={vi.fn()} />)

    // No APM banner and command is editable.
    expect(screen.queryByText(/APM package/)).toBeNull()
    const command = screen.getByDisplayValue('npx') as HTMLInputElement
    expect(command).toHaveProperty('readOnly', false)

    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(mockAuthFetch).toHaveBeenCalled())
    const [url, init] = mockAuthFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/mcp/servers/mine')
    expect(init.method).toBe('PUT')
  })

  it('adds a new project server with POST', async () => {
    const user = userEvent.setup()
    render(<McpServerEditModal server={null} workdir="/proj" onClose={vi.fn()} onSaved={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('e.g. filesystem'), { target: { value: 'new-one' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. npx'), { target: { value: 'npx' } })
    await user.click(screen.getByRole('button', { name: 'Add' }))

    await waitFor(() => expect(mockAuthFetch).toHaveBeenCalled())
    const [url, init] = mockAuthFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/mcp/servers')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toMatchObject({ name: 'new-one', command: 'npx', workdir: '/proj' })
  })
})
