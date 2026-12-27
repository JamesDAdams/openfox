import type { Attachment } from '@shared/types.js'

/**
 * Composer drafts survive a page reload: the typed text and the attached files
 * (pasted screenshots, dropped images, text files) are stored per session in
 * localStorage — the same place the text draft already lived.
 */
const textKey = (sessionId: string) => `openfox:draft:${sessionId}`
const attachmentsKey = (sessionId: string) => `openfox:draft-attachments:${sessionId}`

export function loadDraftText(sessionId: string): string | null {
  return localStorage.getItem(textKey(sessionId))
}

export function saveDraftText(sessionId: string, text: string): void {
  if (text) localStorage.setItem(textKey(sessionId), text)
  else localStorage.removeItem(textKey(sessionId))
}

/**
 * Restores the attachments of a draft. A quota overflow on save drops the
 * whole list rather than bubbling an exception into the composer; the shape is
 * validated on read so a corrupt entry cannot crash the UI.
 */
export function loadDraftAttachments(sessionId: string): Attachment[] {
  try {
    const raw = localStorage.getItem(attachmentsKey(sessionId))
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is Attachment =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as Attachment).id === 'string' &&
        typeof (item as Attachment).data === 'string',
    )
  } catch {
    return []
  }
}

export function saveDraftAttachments(sessionId: string, attachments: Attachment[]): void {
  const key = attachmentsKey(sessionId)
  if (attachments.length === 0) {
    localStorage.removeItem(key)
    return
  }
  try {
    localStorage.setItem(key, JSON.stringify(attachments))
  } catch {
    // Storage full (big screenshots): keep the text draft, drop the images.
    localStorage.removeItem(key)
  }
}

export function clearDraft(sessionId: string): void {
  localStorage.removeItem(textKey(sessionId))
  localStorage.removeItem(attachmentsKey(sessionId))
}
