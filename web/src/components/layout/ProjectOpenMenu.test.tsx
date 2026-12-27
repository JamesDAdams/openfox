// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { clearCache } from '../../lib/resourceCache'

vi.mock('../../hooks/useT', () => ({
  useT: () => (obj: { en: string; fr: string }) => obj.en,
}))

vi.mock('../../lib/api', () => ({
  authFetch: vi.fn(async () => ({ ok: true, json: async () => ({}) })),
}))

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLElement }> = []

function render(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  mounted.push({ root, container })
  act(() => {
    root.render(ui)
  })
  return container
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe('ProjectOpenMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
    clearCache()
  })

  afterEach(() => {
    for (const { root } of mounted.splice(0)) {
      act(() => {
        root.unmount()
      })
    }
  })

  it('lists the available targets in dropdown order and opens the chosen one', async () => {
    const { authFetch } = await import('../../lib/api')
    vi.mocked(authFetch).mockImplementation(async (url: string) => {
      if (url.endsWith('/open-targets')) {
        return {
          ok: true,
          json: async () => ({
            targets: [
              { id: 'folder', label: 'Finder', available: true },
              { id: 'vscode', label: 'VS Code', available: true },
              { id: 'xcode', label: 'Xcode', available: false },
              { id: 'intellij', label: 'IntelliJ IDEA', available: true },
              { id: 'terminal', label: 'Terminal', available: true },
            ],
          }),
        } as unknown as Response
      }
      return { ok: true, json: async () => ({ success: true }) } as unknown as Response
    })

    const { ProjectOpenMenu } = await import('./ProjectOpenMenu')
    const container = render(<ProjectOpenMenu projectId="p1" />)
    await flush()

    const trigger = container.querySelector('[title="Open project folder"]')!
    act(() => {
      trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

    const menu = document.querySelector('[data-testid="session-dropdown-menu"]')!
    const labels = Array.from(menu.querySelectorAll('button')).map((b) => b.textContent)
    expect(labels).toEqual(['Finder', 'VS Code', 'IntelliJ IDEA', 'Terminal'])
    // Every target shows its own brand icon (never the generic app-window placeholder).
    for (const button of Array.from(menu.querySelectorAll('button'))) {
      expect(button.querySelector('svg')).not.toBeNull()
    }
    const vscodeSvg = Array.from(menu.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('VS Code'))
      ?.querySelector('svg')
    expect(vscodeSvg?.getAttribute('viewBox')).toBe('0 0 24 24')

    const vscodeButton = Array.from(menu.querySelectorAll('button')).find((b) => b.textContent === 'VS Code')!
    act(() => {
      vscodeButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

    expect(authFetch).toHaveBeenCalledWith(
      '/api/projects/p1/open-in',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ target: 'vscode' }) }),
    )
  })

  it('falls back to the plain open-folder call when no target is available', async () => {
    const { authFetch } = await import('../../lib/api')
    vi.mocked(authFetch).mockImplementation(async (url: string) => {
      if (url.endsWith('/open-targets')) {
        return { ok: true, json: async () => ({ targets: [] }) } as unknown as Response
      }
      return { ok: true, json: async () => ({ success: true }) } as unknown as Response
    })

    const { ProjectOpenMenu } = await import('./ProjectOpenMenu')
    const container = render(<ProjectOpenMenu projectId="p1" />)
    await flush()

    act(() => {
      container
        .querySelector('[title="Open project folder"]')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    const menu = document.querySelector('[data-testid="session-dropdown-menu"]')!
    const button = menu.querySelector('button')!
    expect(button.textContent).toBe('Open folder')

    act(() => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

    expect(authFetch).toHaveBeenCalledWith('/api/projects/p1/open-folder')
  })
})
