// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const { mockDangerLevels, mockSwitch } = vi.hoisted(() => ({
  mockDangerLevels: { value: [] as Array<{ id: string; pluginId: string; label: { en: string; fr: string } }> },
  mockSwitch: vi.fn(),
}))

vi.mock('../../hooks/usePlugins', () => ({
  usePlugins: () => ({ contributions: { dangerLevels: mockDangerLevels.value } }),
}))

vi.mock('../../hooks/useSetting', () => ({
  useSetting: () => ({ value: '', loading: false }),
}))

vi.mock('../../stores/session', () => ({
  useSessionStore: (selector: (state: unknown) => unknown) => selector({ switchDangerLevel: mockSwitch }),
}))

vi.mock('../../stores/session/session-scope', () => ({
  useSessionScope: () => 'session-1',
  useScopedPaneState: (_id: string, _pane: unknown, _state: unknown, fallback: unknown) =>
    fallback === 'normal' ? 'whitelist_only' : fallback,
}))

import { DangerLevelSelector } from './DangerLevelSelector'
import { builtInDangerLevelViews } from '@shared/danger-levels.js'

beforeEach(() => {
  vi.clearAllMocks()
  mockDangerLevels.value = builtInDangerLevelViews()
})

afterEach(cleanup)

describe('DangerLevelSelector', () => {
  it('renders the built-in whitelist danger levels alongside normal and dangerous', () => {
    render(<DangerLevelSelector />)

    expect(screen.getByRole('button', { name: 'Normal' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Whitelist' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Whitelist Only' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dangerous' })).toBeTruthy()
  })

  it('switches to a built-in whitelist level when clicked', () => {
    render(<DangerLevelSelector />)

    screen.getByRole('button', { name: 'Whitelist Only' }).click()
    expect(mockSwitch).toHaveBeenCalledWith('session-1', 'whitelist_only')
  })
})
