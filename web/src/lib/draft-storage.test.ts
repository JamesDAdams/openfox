// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest'
import { clearDraft, loadDraftAttachments, loadDraftText, saveDraftAttachments, saveDraftText } from './draft-storage'
import type { Attachment } from '@shared/types.js'

function attachment(id: string): Attachment {
  return {
    id,
    filename: `${id}.png`,
    mimeType: 'image/png',
    size: 4,
    data: 'data:image/png;base64,AAAA',
  }
}

describe('draft-storage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('round-trips text and attachments per session', () => {
    saveDraftText('s1', 'look at this')
    saveDraftAttachments('s1', [attachment('a1'), attachment('a2')])

    expect(loadDraftText('s1')).toBe('look at this')
    expect(loadDraftAttachments('s1').map((a) => a.id)).toEqual(['a1', 'a2'])
    expect(loadDraftText('s2')).toBeNull()
    expect(loadDraftAttachments('s2')).toEqual([])
  })

  it('clears both on clearDraft', () => {
    saveDraftText('s1', 'x')
    saveDraftAttachments('s1', [attachment('a1')])
    clearDraft('s1')
    expect(loadDraftText('s1')).toBeNull()
    expect(loadDraftAttachments('s1')).toEqual([])
  })

  it('ignores a corrupt attachments entry', () => {
    localStorage.setItem('openfox:draft-attachments:s1', '{not json')
    expect(loadDraftAttachments('s1')).toEqual([])
    localStorage.setItem('openfox:draft-attachments:s1', JSON.stringify([{ id: 1 }, null, attachment('ok')]))
    expect(loadDraftAttachments('s1').map((a) => a.id)).toEqual(['ok'])
  })

  it('drops the attachments when storage is full instead of throwing', () => {
    const huge = { ...attachment('big'), data: 'x'.repeat(1024) }
    const spy = (() => {
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = () => {
        throw new DOMException('quota', 'QuotaExceededError')
      }
      return () => {
        Storage.prototype.setItem = original
      }
    })()
    try {
      expect(() => saveDraftAttachments('s1', [huge])).not.toThrow()
    } finally {
      spy()
    }
  })
})
