// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { UpdateBanner } from './UpdateBanner'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function mountBanner(): void {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root!.render(<UpdateBanner />))
}

describe('UpdateBanner', () => {
  it('renders null when update_pending is not set', () => {
    mountBanner()
    expect(document.body.textContent).toBe('')
  })

  it('uses fixed positioning and correct z-index when rendered', () => {
    localStorage.setItem('update_pending', 'true')
    localStorage.setItem('openfox_updated_to', '99.0.0')
    mountBanner()
    expect(document.body.innerHTML).toContain('fixed')
    expect(document.body.innerHTML).toContain('z-[100]')
    expect(document.body.innerHTML).toContain('bottom-20')
  })

  // The changelog effect in App.tsx consumes `update_pending` once settings have
  // loaded. The banner's own 8s timer must not race it, or "What's New" never opens
  // after an in-app update.
  it('leaves update_pending untouched when it auto-dismisses', () => {
    localStorage.setItem('update_pending', 'true')
    localStorage.setItem('openfox_updated_to', '99.0.0')
    mountBanner()

    act(() => {
      vi.advanceTimersByTime(9_000)
    })

    expect(document.body.textContent).toBe('')
    expect(localStorage.getItem('openfox_updated_to')).toBeNull()
    expect(localStorage.getItem('update_pending')).toBe('true')
  })
})
