// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useMessageContextMenu } from './useMessageContextMenu'
import type { Message } from '@shared/types.js'

const copyImageToClipboardMock = vi.fn(async (_src: string) => true)

vi.mock('../lib/clipboard', () => ({
  copyImageToClipboard: (src: string) => copyImageToClipboardMock(src),
}))

vi.mock('./usePlugins', () => ({
  usePlugins: () => ({ contributions: { actions: [] }, plugins: [], loading: false, error: null, refresh: vi.fn() }),
}))

vi.mock('./useT', () => ({
  useT: () => (value: { en: string; fr: string }) => value.en,
}))

vi.mock('./useLocalizedString', () => ({
  useLocalizedString: () => (value: { en: string; fr: string }) => value.en,
}))

function message(): Message {
  return { id: 'm1', role: 'user', content: 'hello', timestamp: '2026-01-01T00:00:00.000Z', isStreaming: false }
}

function copyItem(items: Array<{ label: string; onClick?: () => void }>) {
  return items.find((item) => item.label === 'Copy' || item.label === 'Copy image')!
}

describe('useMessageContextMenu — image copy', () => {
  beforeEach(() => {
    copyImageToClipboardMock.mockClear()
    copyImageToClipboardMock.mockResolvedValue(true)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('copies the image itself when the menu was opened on a picture', async () => {
    const onCopy = vi.fn()
    const { result } = renderHook(() => useMessageContextMenu(message(), onCopy, vi.fn(), 'data:image/png;base64,AAAA'))

    const item = copyItem(result.current)
    expect(item.label).toBe('Copy image')
    item.onClick?.()

    expect(copyImageToClipboardMock).toHaveBeenCalledWith('data:image/png;base64,AAAA')
    await Promise.resolve()
    expect(onCopy).not.toHaveBeenCalled()
  })

  it('falls back to the text copy when the browser refuses image writes', async () => {
    copyImageToClipboardMock.mockResolvedValue(false)
    const onCopy = vi.fn()
    const { result } = renderHook(() => useMessageContextMenu(message(), onCopy, vi.fn(), 'data:image/png;base64,AAAA'))

    copyItem(result.current).onClick?.()
    await Promise.resolve()
    await Promise.resolve()

    expect(onCopy).toHaveBeenCalledTimes(1)
  })

  it('keeps the plain Copy label and text copy outside images', () => {
    const onCopy = vi.fn()
    const { result } = renderHook(() => useMessageContextMenu(message(), onCopy, vi.fn(), null))

    const item = copyItem(result.current)
    expect(item.label).toBe('Copy')
    item.onClick?.()
    expect(copyImageToClipboardMock).not.toHaveBeenCalled()
    expect(onCopy).toHaveBeenCalledTimes(1)
  })
})
