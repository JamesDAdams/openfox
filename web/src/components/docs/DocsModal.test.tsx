/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { DocsModal } from './DocsModal'
import { DOC_SECTIONS } from './docs-content'
import { Modal } from '../shared/SelfContainedModal'
import { ModalDepthContext } from '../../lib/modalStack'
import { useEscapeClose } from '../../hooks/useEscapeClose'
import { setLocale } from '@shared/i18n/index.js'
import { useLocaleStore } from '../../stores/locale'

afterEach(() => {
  cleanup()
  act(() => {
    useLocaleStore.setState({ locale: 'en' })
    setLocale('en')
  })
})

function setLocaleWithRender(locale: 'en' | 'fr') {
  act(() => {
    useLocaleStore.setState({ locale })
    setLocale(locale)
  })
}

describe('DocsModal', () => {
  it('renders nothing when closed', () => {
    render(<DocsModal isOpen={false} onClose={() => {}} />)
    expect(screen.queryByTestId('docs-modal')).toBeNull()
  })

  it('renders the modal with every section in the left nav', () => {
    render(<DocsModal isOpen onClose={() => {}} />)
    expect(screen.getByTestId('docs-modal')).toBeTruthy()
    for (const section of DOC_SECTIONS) {
      expect(screen.getByTestId(`docs-tab-${section.id}`)).toBeTruthy()
    }
    expect(screen.getByTestId(`docs-section-${DOC_SECTIONS[0]!.id}`)).toBeTruthy()
  })

  it('switches section when a nav tab is clicked', () => {
    render(<DocsModal isOpen onClose={() => {}} />)
    fireEvent.click(screen.getByTestId('docs-tab-workflows'))
    expect(screen.getByTestId('docs-section-workflows')).toBeTruthy()
    expect(screen.queryByTestId(`docs-section-${DOC_SECTIONS[0]!.id}`)).toBeNull()
  })

  it('advances to the next section with the next button', () => {
    render(<DocsModal isOpen onClose={() => {}} />)
    fireEvent.click(screen.getByTestId('docs-next'))
    expect(screen.getByTestId(`docs-section-${DOC_SECTIONS[1]!.id}`)).toBeTruthy()
  })

  it('calls onClose on Escape and on backdrop click', () => {
    let closed = 0
    render(<DocsModal isOpen onClose={() => closed++} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(closed).toBe(1)
    fireEvent.click(document.querySelector('.bg-black\\/60')!)
    expect(closed).toBe(2)
  })

  it('renders French text when the locale is fr', () => {
    render(<DocsModal isOpen onClose={() => {}} />)
    setLocaleWithRender('fr')
    expect(screen.getByText('Documentation OpenFox')).toBeTruthy()
    expect(screen.getAllByText('Premiers pas').length).toBeGreaterThan(0)
    expect(screen.queryByText('Getting started')).toBeNull()
  })

  it('renders a visual for every section', () => {
    render(<DocsModal isOpen onClose={() => {}} />)
    for (const section of DOC_SECTIONS) {
      fireEvent.click(screen.getByTestId(`docs-tab-${section.id}`))
      const image = screen.getByTestId('docs-media').querySelector('img')
      expect(image?.getAttribute('src')).toContain('/assets/docs/')
    }
  })

  it('references only images that exist in web/public/assets/docs', () => {
    const dir = resolve(__dirname, '../../../public/assets/docs')
    for (const section of DOC_SECTIONS) {
      const file = section.media.src.split('/').pop()!
      expect(existsSync(resolve(dir, file)), file).toBe(true)
    }
  })

  it('resets the scroll position when switching sections', () => {
    render(<DocsModal isOpen onClose={() => {}} />)
    const viewport = screen.getByTestId('docs-scroll')
    viewport.scrollTop = 420
    fireEvent.click(screen.getByTestId('docs-tab-workflows'))
    expect(viewport.scrollTop).toBe(0)
  })

  it('only closes the innermost layer on Escape when a modal opens from it', () => {
    let parentClosed = 0
    let childClosed = 0
    function Host() {
      const depth = useEscapeClose(true, () => parentClosed++)
      return (
        <ModalDepthContext.Provider value={depth}>
          <Modal isOpen onClose={() => childClosed++} title="child">
            <span>inner</span>
          </Modal>
        </ModalDepthContext.Provider>
      )
    }
    render(<Host />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(childClosed).toBe(1)
    expect(parentClosed).toBe(0)
  })
})
