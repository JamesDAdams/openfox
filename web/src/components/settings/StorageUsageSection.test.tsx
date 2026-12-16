/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StorageUsageSection } from './StorageUsageSection'
import { setLocale } from '@shared/i18n/index.js'

const { mockPrune, mockRefresh, usageRef, mockSessionState } = vi.hoisted(() => ({
  mockPrune: vi.fn(),
  mockRefresh: vi.fn(),
  usageRef: { current: null as unknown },
  mockSessionState: { focusedSessionId: null as string | null, currentSession: null as { id: string } | null },
}))

vi.mock('../../hooks/useStorageUsage', () => ({
  useStorageUsage: () => ({
    usage: usageRef.current,
    loading: false,
    error: null,
    refresh: mockRefresh,
  }),
}))

vi.mock('../../lib/resources', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/resources')>()
  return {
    ...actual,
    pruneOldSessionsByAge: mockPrune,
  }
})

vi.mock('../../stores/session', () => ({
  useSessionStore: (selector: (state: typeof mockSessionState) => unknown) => selector(mockSessionState),
}))

const SAMPLE_USAGE = {
  totalBytes: 3 * 1024 * 1024 * 1024,
  rootDir: '/tmp/openfox',
  breakdown: [
    { key: 'conversations', label: 'Conversations', bytes: 2 * 1024 * 1024 * 1024 },
    { key: 'plugins', label: 'Plugins', bytes: 1024 * 1024 * 1024 },
    { key: 'backups', label: 'Backups', bytes: 0 },
  ],
  conversations: {
    bytes: 2 * 1024 * 1024 * 1024,
    count: 12,
    tables: { events: 1, snapshotMessages: 1, sessionPrompts: 1 },
  },
  plugins: [
    { name: 'openfox-codebase-memory', bytes: 459 * 1024 * 1024 },
    { name: 'openfox-quota', bytes: 55 * 1024 * 1024 },
  ],
}

describe('StorageUsageSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setLocale('en')
    usageRef.current = SAMPLE_USAGE
    mockSessionState.focusedSessionId = 'session-1'
    mockSessionState.currentSession = null
    mockPrune.mockResolvedValue({
      deleted: 3,
      freedBytes: 512 * 1024 * 1024,
      keptSessionIds: ['session-1'],
      deletedSessionIds: ['a', 'b', 'c'],
      backupId: 'backup-1',
      vacuumScheduled: true,
    })
  })

  it('renders the total size and per-category breakdown', () => {
    render(<StorageUsageSection />)
    expect(screen.getByText('3.0 GB')).toBeTruthy()
    expect(screen.getByText('Conversations')).toBeTruthy()
    expect(screen.getByText('Plugins')).toBeTruthy()
    expect(screen.getByText('(12)')).toBeTruthy()
    expect(screen.queryByText('Backups')).toBeNull()
  })

  it('expands the plugins row to show each plugin and its size', async () => {
    render(<StorageUsageSection />)
    const user = userEvent.setup()
    expect(screen.queryByText('openfox-quota')).toBeNull()
    expect(screen.getByText('(2)')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Show details' }))

    expect(screen.getByText('openfox-codebase-memory')).toBeTruthy()
    expect(screen.getByText('459 MB')).toBeTruthy()
    expect(screen.getByText('openfox-quota')).toBeTruthy()
    expect(screen.getByText('55.0 MB')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Hide details' }))
    expect(screen.queryByText('openfox-quota')).toBeNull()
  })

  it('shows a loading message when usage is not yet available', () => {
    usageRef.current = null
    render(<StorageUsageSection />)
    expect(screen.getByText('Measuring storage…')).toBeTruthy()
  })

  it('confirms and prunes conversations older than the chosen age', async () => {
    render(<StorageUsageSection />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '30 days' }))
    expect(screen.getByText('Delete Old Conversations')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(mockPrune).toHaveBeenCalledWith(30, 'session-1')
    expect(await screen.findByText('Deleted 3 conversations (1 kept), reclaimed 512 MB.')).toBeTruthy()
  })

  it('reports a failure when the prune request fails', async () => {
    mockPrune.mockRejectedValueOnce(new Error('boom'))
    render(<StorageUsageSection />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '90 days' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Failed to free up space')).toBeTruthy()
  })
})
