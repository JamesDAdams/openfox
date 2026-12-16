// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const { mockAuthFetch } = vi.hoisted(() => ({ mockAuthFetch: vi.fn() }))

vi.mock('../../lib/api', () => ({ authFetch: mockAuthFetch }))

import { WhitelistSettingsForm } from './WhitelistSettingsForm'

const STORED = {
  paths: '/Users/me/Library/Application Support/openfox-dev\n/tmp/allowed',
  rejectionMessage: 'Access denied outside the whitelist.',
}

function mockGet(data = STORED) {
  mockAuthFetch.mockResolvedValue({ ok: true, json: () => Promise.resolve(data) })
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(cleanup)

describe('WhitelistSettingsForm', () => {
  it('loads the whitelist paths of the project', async () => {
    mockGet()
    render(<WhitelistSettingsForm projectId="proj-1" dangerLevel="whitelist" />)

    const paths = (await screen.findByLabelText(/Whitelisted paths/i)) as HTMLTextAreaElement
    expect(paths.value).toBe(STORED.paths)
    expect(mockAuthFetch).toHaveBeenCalledWith('/api/whitelist?projectId=proj-1')
  })

  it('hides the rejection message field in whitelist mode and shows it in whitelist_only', async () => {
    mockGet()
    const { rerender } = render(<WhitelistSettingsForm projectId="proj-1" dangerLevel="whitelist" />)
    await screen.findByLabelText(/Whitelisted paths/i)
    expect(screen.queryByLabelText(/Rejection message/i)).toBeNull()

    rerender(<WhitelistSettingsForm projectId="proj-1" dangerLevel="whitelist_only" />)
    expect(await screen.findByLabelText(/Rejection message/i)).toBeTruthy()
  })

  it('saves edited values through the PUT endpoint', async () => {
    mockGet()
    mockAuthFetch.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return { ok: true, json: () => Promise.resolve(STORED) }
      return { ok: true, json: () => Promise.resolve(STORED) }
    })

    const user = userEvent.setup()
    render(<WhitelistSettingsForm projectId="proj-1" dangerLevel="whitelist_only" />)

    const paths = (await screen.findByLabelText(/Whitelisted paths/i)) as HTMLTextAreaElement
    await user.clear(paths)
    await user.type(paths, '/tmp/new')
    await user.click(screen.getByRole('button', { name: /save/i }))

    await waitFor(() => {
      const put = mockAuthFetch.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PUT')
      expect(put).toBeTruthy()
      expect(put![0]).toBe('/api/whitelist?projectId=proj-1')
      expect(JSON.parse(String((put![1] as RequestInit).body))).toEqual({
        paths: '/tmp/new',
        rejectionMessage: STORED.rejectionMessage,
      })
    })
  })
})
