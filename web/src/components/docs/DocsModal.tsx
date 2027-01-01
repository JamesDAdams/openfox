import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import type { OverlayScrollbarsComponentRef } from 'overlayscrollbars-react'
import { useT } from '../../hooks/useT'
import { useEscapeClose } from '../../hooks/useEscapeClose'
import { ModalDepthContext } from '../../lib/modalStack'
import { ScrollArea } from '../shared/ScrollArea'
import { CloseButton } from '../shared/IconButton'
import { BookIcon } from '../shared/icons'
import { DOC_SECTIONS, type DocMedia, type DocSection } from './docs-content'

function Media({ media }: { media: DocMedia }) {
  const t = useT()
  return (
    <figure className="flex flex-col gap-2" data-testid="docs-media">
      <img src={media.src} alt={''} loading="lazy" className="w-full rounded border border-border bg-bg-primary" />
      <figcaption className="text-xs text-text-muted">{t(media.caption)}</figcaption>
    </figure>
  )
}

function SectionBody({ section, onNext }: { section: DocSection; onNext: ReactNode }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-5" data-testid={`docs-section-${section.id}`}>
      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-semibold text-text-primary">{t(section.title)}</h3>
        <p className="text-sm text-text-secondary">{t(section.summary)}</p>
      </div>
      <ul className="flex flex-col gap-1.5">
        {section.points.map((point, i) => (
          <li key={i} className="flex gap-2 text-sm text-text-primary">
            <span className="text-accent-primary shrink-0">{t({ en: '•', fr: '•' })}</span>
            <span>{t(point)}</span>
          </li>
        ))}
      </ul>
      <Media media={section.media} />
      <div>{onNext}</div>
    </div>
  )
}

interface DocsModalProps {
  isOpen: boolean
  onClose: () => void
}

export function DocsModal({ isOpen, onClose }: DocsModalProps) {
  const t = useT()
  const [sectionId, setSectionId] = useState(DOC_SECTIONS[0]!.id)
  const scrollRef = useRef<OverlayScrollbarsComponentRef<'div'>>(null)
  const depth = useEscapeClose(isOpen, onClose)

  useEffect(() => {
    const viewport = scrollRef.current?.osInstance()?.elements().viewport
    if (viewport) viewport.scrollTop = 0
  }, [sectionId])

  if (!isOpen || typeof document === 'undefined') return null

  const index = Math.max(
    0,
    DOC_SECTIONS.findIndex((s) => s.id === sectionId),
  )
  const section = DOC_SECTIONS[index]!
  const next = DOC_SECTIONS[index + 1]

  return createPortal(
    <ModalDepthContext.Provider value={depth}>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
        <div
          role="dialog"
          aria-label={t({ en: 'Documentation', fr: 'Documentation' })}
          data-testid="docs-modal"
          className="relative w-full max-w-5xl h-[90vh] bg-bg-secondary border border-border rounded shadow-xl flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h2 className="flex items-center gap-2 text-base font-semibold text-text-primary">
              <BookIcon className="w-4 h-4" />
              <span>{t({ en: 'OpenFox Documentation', fr: 'Documentation OpenFox' })}</span>
            </h2>
            <CloseButton
              onClick={onClose}
              aria-label={t({ en: 'Close', fr: 'Fermer' })}
              iconSize="w-5 h-5"
              className="shrink-0"
            />
          </div>
          <div className="flex flex-1 min-h-0">
            <nav
              className="w-52 shrink-0 border-r border-border py-2 overflow-y-auto"
              aria-label={t({ en: 'Sections', fr: 'Sections' })}
            >
              {DOC_SECTIONS.map((item) => {
                const active = item.id === sectionId
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'true' : undefined}
                    data-testid={`docs-tab-${item.id}`}
                    onClick={() => setSectionId(item.id)}
                    className={`w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left transition-colors ${
                      active
                        ? 'bg-bg-tertiary text-text-primary font-medium'
                        : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
                    }`}
                  >
                    {item.icon('w-3.5 h-3.5 shrink-0')}
                    <span>{t(item.title)}</span>
                  </button>
                )
              })}
            </nav>
            <ScrollArea ref={scrollRef} className="flex-1 min-h-0" data-testid="docs-scroll">
              <div className="p-6">
                <SectionBody
                  section={section}
                  onNext={
                    next ? (
                      <button
                        type="button"
                        onClick={() => setSectionId(next.id)}
                        className="text-sm text-accent-primary hover:underline"
                        data-testid="docs-next"
                      >
                        {t({ en: 'Next: {{title}} →', fr: 'Suivant : {{title}} →' }, { title: t(next.title) })}
                      </button>
                    ) : null
                  }
                />
              </div>
            </ScrollArea>
          </div>
        </div>
      </div>
    </ModalDepthContext.Provider>,
    document.body,
  )
}
