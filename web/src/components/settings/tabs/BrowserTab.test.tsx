/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrowserTab } from './BrowserTab'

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

describe('BrowserTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.keys(mockSettings).forEach((k) => delete mockSettings[k])
    delete window.openfoxDesktop
  })

  it('switches Open links in between Built-in Browser and External Browser', async () => {
    const user = userEvent.setup()
    render(<BrowserTab />)

    expect(screen.getByRole('heading', { name: 'Built-in Browser' })).toBeDefined()
    expect(screen.getByText('Browser actuation rules')).toBeDefined()

    await user.click(screen.getByRole('button', { name: 'External Browser' }))
    expect(mockSetSetting).toHaveBeenCalledWith('browser.openLinksIn', 'external')
  })

  it('opens Browser Actuation Permissions view and saves URL rules', async () => {
    const user = userEvent.setup()
    render(<BrowserTab />)

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByText('Browser Actuation Permissions')).toBeDefined()
    expect(screen.getByTestId('browser-execute-url-rules')).toBeDefined()
    expect(screen.getByTestId('browser-download-file-rules')).toBeDefined()

    const addButtons = screen.getAllByRole('button', { name: 'Add' })
    await user.click(addButtons[0]!)
    const patternInput = screen.getByLabelText('URL pattern')
    await user.type(patternInput, 'localhost')
    expect(mockSetSetting).toHaveBeenCalledWith('browser.executeUrlRules', expect.stringContaining('localhost'))

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { name: 'Built-in Browser' })).toBeDefined()
  })
})
