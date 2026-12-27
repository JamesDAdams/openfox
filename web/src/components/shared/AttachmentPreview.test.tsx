// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import type { Attachment } from '@shared/types.js'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../hooks/useT', () => ({
  useT: () => (obj: { en: string; fr: string }) => obj.en,
}))

import { AttachmentPreview } from './AttachmentPreview'

const roots: Array<ReturnType<typeof createRoot>> = []

function render(node: React.ReactElement): HTMLElement {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  roots.push(root)
  act(() => {
    root.render(node)
  })
  return container
}

const imageAttachment: Attachment = {
  id: 'att-img',
  filename: 'shot.png',
  mimeType: 'image/png',
  size: 1024,
  data: 'data:image/png;base64,AAAA',
}

const textAttachment: Attachment = {
  id: 'att-txt',
  filename: 'notes.txt',
  mimeType: 'text/plain',
  size: 64,
  data: 'hello',
}

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount())
  document.body.innerHTML = ''
})

describe('AttachmentPreview', () => {
  it('opens the image in a full-size modal when the thumbnail is clicked', () => {
    const container = render(<AttachmentPreview attachment={imageAttachment} onRemove={vi.fn()} />)
    const button = container.querySelector('button[title="View image"]') as HTMLButtonElement | null
    expect(button).not.toBeNull()

    expect(document.body.querySelectorAll('img')).toHaveLength(1)
    act(() => {
      button!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(document.body.querySelectorAll('img').length).toBe(2)
    expect(document.body.querySelector('img[alt="shot.png"]')).not.toBeNull()
  })

  it('does not open a modal for a non-image attachment', () => {
    const container = render(<AttachmentPreview attachment={textAttachment} onRemove={vi.fn()} />)
    expect(container.querySelector('button[title="View image"]')).toBeNull()
    expect(container.textContent).toContain('TXT')
  })

  it('still removes the attachment through the close button', () => {
    const onRemove = vi.fn()
    const container = render(<AttachmentPreview attachment={imageAttachment} onRemove={onRemove} />)
    const remove = container.querySelector('button[aria-label="Remove shot.png"]') as HTMLButtonElement | null
    expect(remove).not.toBeNull()
    act(() => {
      remove!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(onRemove).toHaveBeenCalledWith('att-img')
  })
})
