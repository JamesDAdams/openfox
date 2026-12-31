import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ResizeHandle } from '../shared/ResizeHandle'
import { ScrollArea } from '../shared/ScrollArea'
import { FullscreenExitIcon, FullscreenIcon, OpenExternalIcon, ReloadIcon, XCloseIcon } from '../shared/icons'
import { usePlugins } from '../../hooks/usePlugins'
import { useLocalizedString } from '../../hooks/useLocalizedString'
import { useResizable } from '../../hooks/useResizable'
import { useT } from '../../hooks/useT'
import { usePluginUiStore, type ActivePluginPanel } from '../../stores/pluginUi'
import { getSessionToken } from '../../lib/api'
import { DeclarativeRenderer } from './DeclarativeRenderer'
import {
  extractScopedValues,
  findPanelContribution,
  nodeDeclarativeKey,
  panelPluginId,
  resolvePanelView,
  useInitPanelContent,
  usePluginProxyAccess,
  type PluginActionContext,
} from './plugin-ui-utils'
import type { PluginUiPanel, PluginUiPanelWidth } from '@shared/plugin.js'

const DEFAULT_INITIAL_WIDTH = 640
const DEFAULT_MIN_WIDTH = 360
const DEFAULT_MAX_WIDTH = 1400
const MIN_SIBLING_CHAT_WIDTH = 320

export function computeSidePanelWidth(
  spec: PluginUiPanelWidth | undefined,
  availableRowWidth: number,
): { initial: number; min: number; max: number } {
  const min = spec?.min ?? DEFAULT_MIN_WIDTH
  const configuredMax = spec?.max ?? DEFAULT_MAX_WIDTH
  const ratio =
    typeof spec?.initialRatio === 'number' && spec.initialRatio > 0 && spec.initialRatio < 1
      ? spec.initialRatio
      : undefined

  if (availableRowWidth <= 0) {
    const max = Math.max(min, configuredMax)
    const initial = Math.max(min, Math.min(max, spec?.initial ?? DEFAULT_INITIAL_WIDTH))
    return { initial, min, max }
  }

  const maxAllowedByRow = Math.max(min, availableRowWidth - MIN_SIBLING_CHAT_WIDTH)
  const max = Math.max(min, Math.min(configuredMax, maxAllowedByRow))
  const target = ratio !== undefined ? Math.round(availableRowWidth * ratio) : (spec?.initial ?? DEFAULT_INITIAL_WIDTH)
  return {
    initial: Math.max(min, Math.min(max, target)),
    min,
    max,
  }
}

function measureAvailableRowWidth(aside: HTMLElement | null): number {
  const parent = aside?.parentElement
  if (!parent) return 0
  const parentWidth = parent.getBoundingClientRect().width || parent.clientWidth
  if (parentWidth <= 0) return 0
  let siblingWidth = 0
  for (const child of Array.from(parent.children)) {
    if (child === aside || !(child instanceof HTMLElement)) continue
    if (child.tagName !== 'ASIDE') continue
    const style = window.getComputedStyle(child)
    if (style.position === 'absolute' || style.position === 'fixed') continue
    siblingWidth += child.getBoundingClientRect().width || child.offsetWidth
  }
  return Math.max(0, parentWidth - siblingWidth)
}

interface PluginSidePanelProps {
  sessionId?: string | null | undefined
  workdir?: string | undefined
  projectId?: string | undefined
}

/**
 * Generic resizable side panel docked beside a session chat feed.
 * Any plugin can register a `PluginUiPanel` with `placement: 'side'` and open
 * it via UI action, RPC response, or server-side `context.openPanel(...)`.
 */
export function PluginSidePanel({ sessionId, workdir, projectId }: PluginSidePanelProps) {
  const { contributions } = usePlugins()
  const sidePanels = usePluginUiStore((state) => state.sidePanels)

  const activePanel = useMemo(() => {
    if (sessionId && sidePanels[sessionId]) return sidePanels[sessionId]
    return sidePanels['__global__'] ?? null
  }, [sessionId, sidePanels])

  const panel = useMemo(
    () => (activePanel ? findPanelContribution(contributions.panels, activePanel, 'side') : undefined),
    [activePanel, contributions.panels],
  )

  const targetPluginId = panelPluginId(panel, activePanel)

  if (!activePanel || !panel || !targetPluginId) return null

  return (
    <PluginSidePanelDock
      key={`${targetPluginId}:${activePanel.panelId}`}
      activePanel={activePanel}
      panel={panel}
      targetPluginId={targetPluginId}
      sessionId={sessionId}
      workdir={workdir}
      projectId={projectId}
    />
  )
}

interface PluginSidePanelDockProps extends PluginSidePanelProps {
  activePanel: ActivePluginPanel
  panel: PluginUiPanel
  targetPluginId: string
}

function PluginSidePanelDock({
  activePanel,
  panel,
  targetPluginId,
  sessionId,
  workdir,
  projectId,
}: PluginSidePanelDockProps) {
  const t = useT()
  const localize = useLocalizedString()
  const closeSidePanel = usePluginUiStore((state) => state.closeSidePanel)
  const publishedValues = usePluginUiStore((state) => state.values)
  const [fullscreen, setFullscreen] = useState(false)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [rowWidth, setRowWidth] = useState(0)
  const asideRef = useRef<HTMLElement | null>(null)
  const initializedWidthRef = useRef(false)
  const token = getSessionToken()

  const widthBounds = useMemo(() => computeSidePanelWidth(panel.width, rowWidth), [panel.width, rowWidth])

  const { width, setWidth, handleMouseDown } = useResizable({
    initialWidth: widthBounds.initial,
    minWidth: widthBounds.min,
    maxWidth: widthBounds.max,
    direction: 'right',
  })

  useLayoutEffect(() => {
    if (fullscreen) return
    const syncRowWidth = () => {
      const measured = measureAvailableRowWidth(asideRef.current)
      if (measured <= 0) return
      setRowWidth(measured)
      const next = computeSidePanelWidth(panel.width, measured)
      if (!initializedWidthRef.current) {
        initializedWidthRef.current = true
        setWidth(next.initial)
      } else {
        setWidth((prev) => Math.max(next.min, Math.min(next.max, prev)))
      }
    }

    syncRowWidth()
    window.addEventListener('resize', syncRowWidth)
    const parent = asideRef.current?.parentElement
    const observer = typeof ResizeObserver !== 'undefined' && parent ? new ResizeObserver(() => syncRowWidth()) : null
    if (observer && parent) observer.observe(parent)

    return () => {
      window.removeEventListener('resize', syncRowWidth)
      observer?.disconnect()
    }
  }, [fullscreen, panel.width, setWidth])

  const effectiveSessionId = activePanel.context?.sessionId ?? sessionId ?? undefined
  const panelContext: PluginActionContext & { pluginId: string } = {
    pluginId: targetPluginId,
    ...(effectiveSessionId ? { sessionId: effectiveSessionId } : {}),
    ...((activePanel.context?.workdir ?? workdir) ? { workdir: activePanel.context?.workdir ?? workdir } : {}),
    ...((activePanel.context?.projectId ?? projectId)
      ? { projectId: activePanel.context?.projectId ?? projectId }
      : {}),
  }

  useInitPanelContent(targetPluginId, activePanel.panelId, !activePanel.skipInitPanel, panelContext)

  useEffect(() => {
    if (!fullscreen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [fullscreen])

  const values = extractScopedValues(publishedValues, targetPluginId, activePanel.panelId, effectiveSessionId)
  const dynamicTitle = typeof values['title'] === 'string' && values['title'] ? values['title'] : localize(panel.title)
  const { resolvedIframe, sandboxAttr, contentNodes, footerNodes } = resolvePanelView(
    panel,
    values,
    targetPluginId,
    token,
    panelContext,
  )
  const proxyAccessReady = usePluginProxyAccess(targetPluginId, resolvedIframe?.src)

  const handleClose = () => {
    setFullscreen(false)
    closeSidePanel(effectiveSessionId)
  }

  const panelBody = (
    <div className="flex flex-col h-full min-h-0 bg-primary">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-secondary shrink-0">
        <div className="text-xs font-medium text-text-primary truncate flex-1" title={dynamicTitle}>
          {dynamicTitle}
        </div>
        {resolvedIframe && (
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-primary/60 transition-colors"
            title={t({ en: 'Reload', fr: 'Recharger' })}
            aria-label={t({ en: 'Reload', fr: 'Recharger' })}
          >
            <ReloadIcon className="w-3.5 h-3.5" />
          </button>
        )}
        {resolvedIframe?.externalUrl && (
          <a
            href={resolvedIframe.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-primary/60 transition-colors"
            title={t({ en: 'Open in browser', fr: 'Ouvrir dans le navigateur' })}
            aria-label={t({ en: 'Open in browser', fr: 'Ouvrir dans le navigateur' })}
          >
            <OpenExternalIcon className="w-3.5 h-3.5" />
          </a>
        )}
        <button
          type="button"
          onClick={() => setFullscreen((v) => !v)}
          className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-primary/60 transition-colors"
          title={
            fullscreen
              ? t({ en: 'Exit fullscreen', fr: 'Quitter le plein écran' })
              : t({ en: 'Fullscreen', fr: 'Plein écran' })
          }
          aria-label={
            fullscreen
              ? t({ en: 'Exit fullscreen', fr: 'Quitter le plein écran' })
              : t({ en: 'Fullscreen', fr: 'Plein écran' })
          }
        >
          {fullscreen ? <FullscreenExitIcon className="w-3.5 h-3.5" /> : <FullscreenIcon className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={handleClose}
          className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-primary/60 transition-colors"
          title={t({ en: 'Close panel', fr: 'Fermer le panneau' })}
          aria-label={t({ en: 'Close panel', fr: 'Fermer le panneau' })}
        >
          <XCloseIcon className="w-3.5 h-3.5" />
        </button>
      </div>

      {resolvedIframe?.proxiedForRemote && (
        <div className="px-3 py-1.5 text-[11px] bg-accent-warning/10 border-b border-accent-warning/20 text-text-secondary flex items-center justify-between gap-2 shrink-0">
          <span>
            {t({
              en: 'Remote view proxied through OpenFox server. Some interactive editors may require a direct local connection.',
              fr: 'Vue distante relayée via le serveur OpenFox. Certains éditeurs interactifs peuvent nécessiter un accès local direct.',
            })}
          </span>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden">
        {resolvedIframe ? (
          <iframe
            key={`${resolvedIframe.src}:${reloadNonce}`}
            src={proxyAccessReady ? resolvedIframe.src : undefined}
            sandbox={sandboxAttr}
            className="w-full h-full border-0 bg-primary"
            title={dynamicTitle}
          />
        ) : (
          <ScrollArea className="h-full p-3">
            <div className="flex flex-col gap-3">
              {contentNodes.map((node, index) => (
                <DeclarativeRenderer
                  key={nodeDeclarativeKey(node, index)}
                  node={node}
                  values={values}
                  context={panelContext}
                />
              ))}
            </div>
          </ScrollArea>
        )}
      </div>

      {footerNodes.length > 0 && (
        <div className="px-3 py-2 border-t border-border bg-secondary shrink-0 flex flex-col gap-2">
          {footerNodes.map((node, index) => (
            <DeclarativeRenderer
              key={nodeDeclarativeKey(node, index)}
              node={node}
              values={values}
              context={panelContext}
            />
          ))}
        </div>
      )}
    </div>
  )

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-primary flex flex-col" data-testid="plugin-side-panel-fullscreen">
        {panelBody}
      </div>
    )
  }

  return (
    <aside
      ref={asideRef}
      data-testid="plugin-side-panel"
      className="shrink-0 border-l border-border bg-primary relative min-w-0 flex flex-col"
      style={{ width }}
    >
      <ResizeHandle side="left" onMouseDown={handleMouseDown} />
      {panelBody}
    </aside>
  )
}
