/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { UpdatesTab } from './UpdatesTab'
import { BackupsTab } from './BackupsTab'

const { mockSettings, mockSetSetting, mockCheck } = vi.hoisted(() => ({
  mockSettings: {} as Record<string, string>,
  mockSetSetting: vi.fn(),
  mockCheck: vi.fn(),
}))

vi.mock('../../../hooks/useSetting', () => ({
  useSetting: (key: string, fallback = '') => ({ value: mockSettings[key] ?? fallback, loading: false }),
}))

vi.mock('../../../lib/resources', async (importOriginal) => ({
  ...(await importOriginal()),
  setSetting: mockSetSetting,
}))

vi.mock('../../../hooks/useConfig', () => ({
  useConfig: () => ({ config: { version: '3.26.8' } }),
}))

vi.mock('../../../stores/update', () => ({
  useUpdateStore: (selector: (state: unknown) => unknown) =>
    selector({ status: 'upToDate', latest: '3.26.8', check: mockCheck }),
}))

describe('UpdatesTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.keys(mockSettings).forEach((k) => delete mockSettings[k])
    delete window.openfoxDesktop
  })

  it('renders updates, channel, registry, check interval, and changelog controls without backups', () => {
    render(<UpdatesTab />)
    expect(screen.getByText('Updates')).toBeDefined()
    expect(screen.getByText('v3.26.8')).toBeDefined()
    expect(screen.getByText('Update Channel')).toBeDefined()
    expect(screen.getByLabelText('Update Registry')).toBeDefined()
    expect(screen.getByLabelText('Check for OpenFox updates')).toBeDefined()
    expect(screen.getByText('View Changelog →')).toBeDefined()
    expect(screen.getByTestId('openfox-desktop-promo')).toBeDefined()
    expect(screen.queryByTestId('openfox-desktop-updater')).toBeNull()
    expect(screen.queryByText('Backups & Rollback')).toBeNull()
  })

  it('renders Backups & Rollback inside BackupsTab', () => {
    render(<BackupsTab />)
    expect(screen.getByText('Backups & Rollback')).toBeDefined()
    expect(screen.getByText('Create Backup')).toBeDefined()
  })

  it('shows Open OpenFox Desktop when desktop app is already installed', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/auto-update/desktop-status')) {
        return {
          ok: true,
          json: async () => ({ installed: true, version: '0.1.1', path: '/Applications/OpenFox.app' }),
        } as Response
      }
      if (url.includes('/api/auto-update/launch-desktop')) {
        return {
          ok: true,
          json: async () => ({ success: true, path: '/Applications/OpenFox.app' }),
        } as Response
      }
      return { ok: true, json: async () => ({}) } as Response
    })

    const user = userEvent.setup()
    render(<UpdatesTab />)
    expect(await screen.findByTestId('openfox-desktop-installed')).toBeDefined()
    expect(screen.getByText('OpenFox Desktop is installed')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Install openfox-desktop' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Open OpenFox Desktop' }))
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/api/auto-update/launch-desktop'), {
      method: 'POST',
    })
    fetchSpy.mockRestore()
  })

  it('installs openfox-desktop directly when clicking Install openfox-desktop in browser mode', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/auto-update/install-desktop')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            version: '0.1.0',
            installedPath: '/Applications/OpenFox.app',
            launched: true,
          }),
        } as Response
      }
      return { ok: true, json: async () => ({ backups: [] }) } as Response
    })

    const user = userEvent.setup()
    render(<UpdatesTab />)
    await user.click(screen.getByRole('button', { name: 'Install openfox-desktop' }))

    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/api/auto-update/install-desktop'), {
      method: 'POST',
    })
    expect(await screen.findByText('OpenFox Desktop v0.1.0 installed and launched.')).toBeDefined()
    fetchSpy.mockRestore()
  })

  it('renders the OpenFox Desktop updater section only when running inside openfox-desktop', async () => {
    const checkForUpdates = vi.fn().mockResolvedValue({
      status: 'upToDate',
      currentVersion: '0.1.0',
    })
    window.openfoxDesktop = {
      isDesktop: true,
      getInfo: vi.fn().mockResolvedValue({
        isDesktop: true,
        version: '0.1.0',
        managedServer: true,
        serverUrl: 'http://127.0.0.1:10369',
        updateState: { status: 'idle', currentVersion: '0.1.0' },
      }),
      checkForUpdates,
      downloadUpdate: vi.fn(),
      installUpdate: vi.fn(),
      openExternal: vi.fn(),
      onUpdateState: vi.fn().mockReturnValue(() => undefined),
    }

    const user = userEvent.setup()
    render(<UpdatesTab />)
    expect(screen.queryByTestId('openfox-desktop-promo')).toBeNull()
    expect(screen.getByTestId('openfox-desktop-updater')).toBeDefined()
    expect(await screen.findByText('Managed server')).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'Check for Desktop Updates' }))
    expect(checkForUpdates).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Up to date')).toBeDefined()
  })

  it('renders update channel selector, asks confirmation, and changes channel', async () => {
    const user = userEvent.setup()
    const { container } = render(<UpdatesTab />)
    const select = container.querySelector('select') as HTMLSelectElement
    expect(select).toBeTruthy()

    await user.selectOptions(select, 'pre-release')
    expect(document.body.textContent).toContain('Switch to Pre-release branch?')

    const confirmBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Switch branch'),
    )
    expect(confirmBtn).toBeTruthy()
    await user.click(confirmBtn!)

    expect(mockSetSetting).toHaveBeenCalledWith('update.channel', 'pre-release')
    expect(container.textContent).toContain('Warning: this branch may be unstable')

    await user.selectOptions(select, 'dev')
    expect(document.body.textContent).toContain('Switch to Dev branch?')
    const confirmBtnDev = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Switch branch'),
    )
    await user.click(confirmBtnDev!)

    expect(mockSetSetting).toHaveBeenCalledWith('update.channel', 'dev')
    expect(container.textContent).toContain('Warning: this branch is even less stable')
  })

  it('persists update.registry and re-checks when switching to github', async () => {
    render(<UpdatesTab />)
    const select = screen.getByLabelText('Update Registry')
    await userEvent.setup().selectOptions(select, 'github')
    expect(mockSetSetting).toHaveBeenCalledWith('update.registry', 'github')
    expect(mockCheck).toHaveBeenCalledWith(true, 'stable', 'github')
  })

  it('renders the OpenFox update check interval selector and persists it', async () => {
    const user = userEvent.setup()
    const { container } = render(<UpdatesTab />)
    const select = container.querySelector('#openfox-update-check-interval') as HTMLSelectElement
    expect(select).toBeTruthy()
    expect(select.value).toBe('1h')
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['5m', '30m', '1h', '3h', '6h', '12h', '24h'])

    await user.selectOptions(select, '30m')
    expect(mockSetSetting).toHaveBeenCalledWith('update.checkInterval', '30m')
  })
})
