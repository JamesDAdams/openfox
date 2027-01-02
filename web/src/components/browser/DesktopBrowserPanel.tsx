import { useEffect, useRef, useState } from 'react'
import { ResizeHandle } from '../shared/ResizeHandle'
import { ArrowLeftIcon, ArrowRightIcon, ReloadIcon, XCloseIcon } from '../shared/icons'
import { useResizable } from '../../hooks/useResizable'
import { useSetting } from '../../hooks/useSetting'
import { SETTINGS_KEYS } from '../../lib/resources'
import { useT } from '../../hooks/useT'
import type { DesktopBrowserRule, DesktopBrowserState } from '../../types/desktop'

function hasCoveringOverlay(): boolean {
  if (typeof document === 'undefined') return false
  return Boolean(
    document.querySelector('[role="dialog"], [data-testid="session-dropdown-menu"], [data-modal-backdrop]'),
  )
}

/**
 * Right-side docked browser panel for OpenFox Desktop (Electron 36).
 * Renders the toolbar, live agent status bar with Stop button, and a viewport
 * placeholder whose exact screen bounds are mirrored to the native
 * `WebContentsView` in the Electron main process.
 */
export function DesktopBrowserPanel() {
  const t = useT()
  const browser = typeof window !== 'undefined' ? window.openfoxDesktop?.browser : undefined
  const viewportRef = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<DesktopBrowserState | null>(null)
  const [urlInput, setUrlInput] = useState('')
  const [editingUrl, setEditingUrl] = useState(false)
  const openLinksInRaw = useSetting(SETTINGS_KEYS.BROWSER_OPEN_LINKS_IN, 'builtin').value
  const downloadLocation = useSetting(SETTINGS_KEYS.BROWSER_DOWNLOAD_LOCATION, '').value
  const downloadRulesRaw = useSetting(SETTINGS_KEYS.BROWSER_DOWNLOAD_FILE_RULES, '[]').value

  useEffect(() => {
    if (!browser?.syncSettings) return
    let downloadFileRules: DesktopBrowserRule[] = []
    try {
      const parsed = JSON.parse(downloadRulesRaw) as unknown
      if (Array.isArray(parsed)) downloadFileRules = parsed as DesktopBrowserRule[]
    } catch {
      downloadFileRules = []
    }
    browser.syncSettings({
      openLinksIn: openLinksInRaw === 'external' ? 'external' : 'builtin',
      downloadLocation,
      downloadFileRules,
    })
  }, [browser, openLinksInRaw, downloadLocation, downloadRulesRaw])

  const { width, handleMouseDown } = useResizable({
    initialWidth: 600,
    minWidth: 360,
    maxWidth: 1100,
    direction: 'right',
  })

  useEffect(() => {
    if (!browser) return
    let cancelled = false
    void browser
      .getState()
      .then((initial) => {
        if (!cancelled) {
          setState(initial)
          setUrlInput(initial.url)
        }
      })
      .catch(() => undefined)
    const unsubscribe = browser.onState((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
      unsubscribe()
      browser.setBounds({ visible: false, x: 0, y: 0, width: 0, height: 0 })
    }
  }, [browser])

  useEffect(() => {
    if (!editingUrl && state?.url !== undefined) {
      setUrlInput(state.url)
    }
  }, [state?.url, editingUrl])

  useEffect(() => {
    if (!browser) return
    const sync = () => {
      const el = viewportRef.current
      if (!state?.open || !el || hasCoveringOverlay()) {
        browser.setBounds({ visible: false, x: 0, y: 0, width: 0, height: 0 })
        return
      }
      const rect = el.getBoundingClientRect()
      browser.setBounds({
        visible: rect.width >= 10 && rect.height >= 10,
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
      })
    }

    sync()
    const raf = requestAnimationFrame(sync)
    window.addEventListener('resize', sync)

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null
    if (resizeObserver && viewportRef.current) resizeObserver.observe(viewportRef.current)

    const mutationObserver = typeof MutationObserver !== 'undefined' ? new MutationObserver(sync) : null
    if (mutationObserver) mutationObserver.observe(document.body, { childList: true, subtree: true })

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', sync)
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
    }
  }, [browser, state?.open, width])

  if (!browser || !state?.open) return null

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault()
    setEditingUrl(false)
    void browser.navigate(urlInput)
  }

  return (
    <aside
      data-testid="desktop-browser-panel"
      className="shrink-0 relative flex flex-col border-l border-border bg-secondary min-w-0 h-full"
      style={{ width }}
    >
      <ResizeHandle side="left" onMouseDown={handleMouseDown} />

      {/* Browser toolbar */}
      <div className="flex items-center gap-1 px-2 h-10 border-b border-border bg-secondary shrink-0">
        <button
          type="button"
          onClick={() => void browser.back()}
          disabled={!state.canGoBack}
          className="p-1 rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary disabled:opacity-40"
          title={t({ en: 'Back', fr: 'Précédent' })}
          aria-label={t({ en: 'Back', fr: 'Précédent' })}
        >
          <ArrowLeftIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void browser.forward()}
          disabled={!state.canGoForward}
          className="p-1 rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary disabled:opacity-40"
          title={t({ en: 'Forward', fr: 'Suivant' })}
          aria-label={t({ en: 'Forward', fr: 'Suivant' })}
        >
          <ArrowRightIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void browser.reload()}
          className="p-1 rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary"
          title={t({ en: 'Reload', fr: 'Recharger' })}
          aria-label={t({ en: 'Reload', fr: 'Recharger' })}
        >
          <ReloadIcon className={`w-3.5 h-3.5 ${state.loading ? 'animate-spin' : ''}`} />
        </button>

        <form onSubmit={handleSubmitUrl} className="flex-1 min-w-0 mx-1">
          <input
            type="text"
            value={urlInput}
            onFocus={() => setEditingUrl(true)}
            onBlur={() => setEditingUrl(false)}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={t({ en: 'Enter URL…', fr: 'Entrer une URL…' })}
            aria-label={t({ en: 'Browser URL', fr: 'URL du navigateur' })}
            className="w-full px-2.5 py-1 text-xs rounded bg-bg-primary border border-border text-text-primary focus:outline-none focus:ring-1 focus:ring-accent-primary"
          />
        </form>

        <button
          type="button"
          onClick={() => void browser.close()}
          className="p-1 rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary"
          title={t({ en: 'Close browser', fr: 'Fermer le navigateur' })}
          aria-label={t({ en: 'Close browser', fr: 'Fermer le navigateur' })}
        >
          <XCloseIcon className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Compact strip only when stopped (live cursor + Stop pill render directly inside the page) */}
      {state.stopped && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border bg-accent-error/10 shrink-0">
          <span className="text-xs text-text-primary truncate">
            {t({ en: 'Agent stopped by user', fr: 'Agent arrêté par l’utilisateur' })}
          </span>
          <button
            type="button"
            onClick={() => void browser.resume()}
            className="px-2 py-0.5 rounded text-xs font-medium bg-accent-primary/25 text-text-primary hover:bg-accent-primary/40 shrink-0"
          >
            {t({ en: 'Resume', fr: 'Reprendre' })}
          </button>
        </div>
      )}

      {/* Native WebContentsView is positioned directly over this container */}
      <div
        ref={viewportRef}
        data-testid="desktop-browser-viewport"
        className="flex-1 min-h-0 min-w-0 bg-primary flex items-center justify-center"
      >
        <span className="text-xs text-text-muted">
          {t({ en: 'Embedded browser active', fr: 'Navigateur intégré actif' })}
        </span>
      </div>
    </aside>
  )
}
