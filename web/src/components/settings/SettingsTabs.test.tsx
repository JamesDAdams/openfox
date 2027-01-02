// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SettingsTabs } from './SettingsTabs'

afterEach(cleanup)

describe('SettingsTabs', () => {
  it('renders tabs with aria-selected and calls onChange on click', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(
      <SettingsTabs
        tabs={[
          { id: 'general', label: 'General' },
          { id: 'apm', label: 'APM', showDot: true },
        ]}
        active="general"
        onChange={onChange}
      />,
    )
    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(2)
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true')
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('false')

    await user.click(tabs[1]!)
    expect(onChange).toHaveBeenCalledWith('apm')
  })

  it('renders vertical sidebar tabs with aria-orientation and calls onChange on click', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(
      <SettingsTabs
        orientation="vertical"
        tabs={[
          { id: 'instructions', label: 'Instructions' },
          { id: 'updates', label: 'Updates', showDot: true },
        ]}
        active="instructions"
        onChange={onChange}
      />,
    )
    expect(screen.getByRole('tablist').getAttribute('aria-orientation')).toBe('vertical')
    const tabs = screen.getAllByRole('tab')
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true')
    await user.click(tabs[1]!)
    expect(onChange).toHaveBeenCalledWith('updates')
  })
})
