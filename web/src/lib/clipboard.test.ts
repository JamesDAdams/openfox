// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyImageToClipboard, copyToClipboard } from './clipboard'

describe('clipboard', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('writes plain text when no image source is provided', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await copyToClipboard('hello')
    expect(writeText).toHaveBeenCalledWith('hello')
  })

  it('writes a PNG ClipboardItem for image sources', async () => {
    const blob = new Blob(['png-bytes'], { type: 'image/png' })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ blob: async () => blob } as unknown as Response)
    const write = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { write, writeText: vi.fn() }, configurable: true })

    const ok = await copyImageToClipboard('data:image/png;base64,AAAA')

    expect(ok).toBe(true)
    expect(write).toHaveBeenCalledTimes(1)
    const items = (write.mock.calls[0] as unknown[])[0] as ClipboardItem[]
    expect(items[0]?.types).toContain('image/png')
  })

  it('returns false when the browser cannot write images so callers can fall back', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn() }, configurable: true })
    await expect(copyImageToClipboard('data:image/png;base64,AAAA')).resolves.toBe(false)
  })

  it('returns false when the image cannot be fetched', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    const write = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { write, writeText: vi.fn() }, configurable: true })
    await expect(copyImageToClipboard('https://example.test/a.png')).resolves.toBe(false)
    expect(write).not.toHaveBeenCalled()
  })
})
