/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DesktopBrowserPanel } from './DesktopBrowserPanel'
import type { DesktopBrowserState } from '../../types/desktop'

describe('DesktopBrowserPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete window.openfoxDesktop
  })

  afterEach(() => {
    cleanup()
    delete window.openfoxDesktop
  })

  it('renders nothing outside OpenFox Desktop', () => {
    const { container } = render(<DesktopBrowserPanel />)
    expect(container.firstChild).toBeNull()
  })

  it('renders browser controls and Resume strip when stopped inside OpenFox Desktop', async () => {
    const state: DesktopBrowserState = {
      open: true,
      url: 'https://example.com',
      title: 'Example',
      loading: false,
      canGoBack: true,
      canGoForward: false,
      agentActive: false,
      lastAction: 'Stopped by user',
      stopped: true,
    }
    const resume = vi.fn().mockResolvedValue(undefined)
    const setBounds = vi.fn()
    window.openfoxDesktop = {
      isDesktop: true,
      getInfo: vi.fn(),
      checkForUpdates: vi.fn(),
      downloadUpdate: vi.fn(),
      installUpdate: vi.fn(),
      openExternal: vi.fn(),
      onUpdateState: vi.fn().mockReturnValue(() => undefined),
      browser: {
        getState: vi.fn().mockResolvedValue(state),
        setBounds,
        navigate: vi.fn().mockResolvedValue(undefined),
        back: vi.fn().mockResolvedValue(undefined),
        forward: vi.fn().mockResolvedValue(undefined),
        reload: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
        resume,
        close: vi.fn().mockResolvedValue(undefined),
        onState: vi.fn().mockReturnValue(() => undefined),
      },
    }

    const user = userEvent.setup()
    render(<DesktopBrowserPanel />)

    expect(await screen.findByTestId('desktop-browser-panel')).toBeDefined()
    expect(screen.getByText('Agent stopped by user')).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Resume' }))
    expect(resume).toHaveBeenCalledTimes(1)
    expect(setBounds).toHaveBeenCalled()
  })
})
