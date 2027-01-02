import { Component, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { usePlugins } from '../../hooks/usePlugins'
import {
  PluginZoneAncestorsContext,
  extraContextKey,
  extraContextParams,
  extractScopedValues,
  isContributionVisible,
  type PluginActionContext,
} from './plugin-ui-utils'
import { invokePluginRpc } from '../../lib/plugin-actions'
import { resetBackgroundRpcScheduler, scheduleBackgroundPluginRpc } from '../../lib/plugin-rpc-scheduler'
import { DeclarativeRenderer } from './DeclarativeRenderer'
import { usePluginUiStore } from '../../stores/pluginUi'
import type {
  DeclarativeNode,
  PluginUiComponent,
  PluginUiContentSource,
  PluginUiOverride,
  PluginZoneId,
} from '@shared/plugin.js'

function contextString(context: PluginActionContext, key: string): string | undefined {
  const value = context[key]
  return typeof value === 'string' && value ? value : undefined
}

function contentFromResult(result: unknown): DeclarativeNode | undefined {
  if (!result || typeof result !== 'object') return undefined
  const body = result as { content?: unknown; nodes?: unknown }
  if (body.content && typeof body.content === 'object') return body.content as DeclarativeNode
  if (Array.isArray(body.nodes) && body.nodes.length > 0) {
    return { type: 'stack', direction: 'column', gap: 'sm', children: body.nodes as DeclarativeNode[] }
  }
  return undefined
}

/**
 * Resolve a contribution's node from its `contentSource` RPC, passing the zone
 * context so the plugin can render per-context (e.g. per provider) content. The
 * RPC is re-called on `refreshMs` while the contribution stays mounted; a
 * failing call keeps the last rendered content.
 *
 * Results are cached by plugin + method + item + context key, so a remount (the
 * edge-peek sidebar collapsing/unmounting between hovers) renders its first
 * paint synchronously from cache instead of waiting for the RPC round-trip.
 */
const contentCache = new Map<string, DeclarativeNode>()
const contentFetchedAt = new Map<string, number>()
const inFlightContent = new Map<string, Promise<DeclarativeNode | undefined>>()

const DEFAULT_CONTENT_FRESH_MS = 10_000

/**
 * User-initiated modal/form zones whose contentSource RPCs must never wait
 * behind background sidebar/repo polls in `scheduleBackgroundPluginRpc`.
 */
const INTERACTIVE_ZONES = new Set<PluginZoneId>(['provider.modal.auth'])

function contentCacheKey(pluginId: string, method: string, itemId: string, context: PluginActionContext): string {
  const parts = [
    pluginId,
    method,
    itemId,
    contextString(context, 'workdir') ?? '',
    contextString(context, 'sessionId') ?? '',
    contextString(context, 'projectId') ?? '',
    contextString(context, 'providerId') ?? '',
    contextString(context, 'modelId') ?? '',
    contextString(context, 'tabId') ?? '',
    contextString(context, 'projectName') ?? '',
    extraContextKey(context),
  ]
  return parts.join('\u0000')
}

const MAX_CACHE_ENTRIES = 500

function cacheSet(key: string, node: DeclarativeNode): void {
  contentCache.delete(key)
  contentCache.set(key, node)
  contentFetchedAt.delete(key)
  contentFetchedAt.set(key, Date.now())
  // Per-repo entries (repo+branch) are unbounded otherwise: drop the oldest.
  while (contentCache.size > MAX_CACHE_ENTRIES) {
    const oldest = contentCache.keys().next().value
    if (oldest === undefined) break
    contentCache.delete(oldest)
    contentFetchedAt.delete(oldest)
  }
}

export function clearContentSourceCache(): void {
  contentCache.clear()
  contentFetchedAt.clear()
  inFlightContent.clear()
  resetBackgroundRpcScheduler()
}

function buildContentSourceRequest(itemId: string, context: PluginActionContext) {
  const params: Record<string, unknown> = { contributionId: itemId }
  const workdir = contextString(context, 'workdir')
  const sessionId = contextString(context, 'sessionId')
  const projectId = contextString(context, 'projectId')
  if (workdir) params['workdir'] = workdir
  for (const k of ['providerId', 'modelId', 'tabId', 'projectName'] as const) {
    const v = contextString(context, k)
    if (v) params[k] = v
  }
  Object.assign(params, extraContextParams(context))
  const rpcContext = {
    ...(sessionId ? { sessionId } : {}),
    ...(workdir ? { workdir } : {}),
    ...(projectId ? { projectId } : {}),
  }
  return { params, rpcContext }
}

function fetchContentSource(
  pluginId: string,
  method: string,
  itemId: string,
  context: PluginActionContext,
  cacheKey: string,
  signal?: AbortSignal,
  interactive = false,
  forceFresh = false,
): Promise<DeclarativeNode | undefined> {
  const existing = inFlightContent.get(cacheKey)
  if (existing && !forceFresh) return existing

  const { params, rpcContext } = buildContentSourceRequest(itemId, context)
  const invoke = () => invokePluginRpc(pluginId, method, params, rpcContext)
  const promise = (interactive ? invoke() : scheduleBackgroundPluginRpc(invoke, signal))
    .then((result) => {
      const node = contentFromResult(result)
      if (node !== undefined) {
        cacheSet(cacheKey, node)
      }
      return node
    })
    .finally(() => {
      if (inFlightContent.get(cacheKey) === promise) {
        inFlightContent.delete(cacheKey)
      }
    })

  inFlightContent.set(cacheKey, promise)
  return promise
}

/**
 * Fetch a zone's contentSource RPCs ahead of mount so a collapsed/unmounted
 * zone (edge-peek sidebar) renders on its very first paint instead of blanking
 * while the RPC resolves.
 *
 * Intentionally does NOT recursively prewarm nested `pluginZone` nodes: on a
 * multi-repo workspace (20+ repos), eager recursive prewarming would queue
 * dozens of RPCs for a collapsed sidebar. Mounted nested zones fetch on their
 * own through the bounded background RPC scheduler.
 */
export function prewarmZoneContent(
  zoneId: PluginZoneId,
  context: PluginActionContext,
  contributions: { overrides?: PluginUiOverride[]; components?: PluginUiComponent[] },
): void {
  if (typeof document !== 'undefined' && document.hidden) return
  const items = [
    ...(contributions.overrides ?? []).filter((o) => o.zone === zoneId),
    ...(contributions.components ?? []).filter((c) => c.zone === zoneId),
  ]
  for (const item of items) {
    if (!item.contentSource || !item.pluginId) continue
    const { method } = item.contentSource
    const key = contentCacheKey(item.pluginId, method, item.id, context)
    if (contentCache.has(key) || inFlightContent.has(key)) continue
    void fetchContentSource(item.pluginId, method, item.id, context, key).catch(() => undefined)
  }
}

/**
 * Prewarm the RPC contentSources of `zones` while they are unmounted (collapsed
 * sidebar), keyed by the same context the mounted zone will read. The effect
 * re-fires when the key inputs change, so switching session/workdir warms the
 * new context instead of reusing the old one.
 */
export function usePrewarmZoneContent(
  zones: PluginZoneId[],
  context: PluginActionContext,
  contributions: { overrides?: PluginUiOverride[]; components?: PluginUiComponent[] },
): void {
  const contextKey = contentCacheKey('', '', '', context)
  const zonesKey = zones.join(',')
  useEffect(() => {
    for (const zone of zonesKey.split(',') as PluginZoneId[]) prewarmZoneContent(zone, context, contributions)
    // `contextKey` captures the context identity (workdir/session/project/zone params).
  }, [zonesKey, contextKey, contributions])
}

function useContentSource(
  source: PluginUiContentSource | undefined,
  pluginId: string | undefined,
  itemId: string,
  context: PluginActionContext,
  interactive = false,
): DeclarativeNode | undefined {
  const method = source?.method
  const refreshMs = source?.refreshMs
  const providerId = contextString(context, 'providerId')
  const modelId = contextString(context, 'modelId')
  const tabId = contextString(context, 'tabId')
  const sessionId = contextString(context, 'sessionId')
  const workdir = contextString(context, 'workdir')
  const projectId = contextString(context, 'projectId')
  const projectName = contextString(context, 'projectName')
  const cacheKey = pluginId && method ? contentCacheKey(pluginId, method, itemId, context) : ''
  const pluginRevision = usePluginUiStore((state) => (interactive && pluginId ? (state.revisions[pluginId] ?? 0) : 0))

  const [content, setContent] = useState<DeclarativeNode | undefined>(() =>
    cacheKey ? contentCache.get(cacheKey) : undefined,
  )

  useEffect(() => {
    if (!pluginId || pluginId === 'unknown' || !method) {
      setContent(undefined)
      return
    }
    let cancelled = false
    let tickInFlight = false
    let activeController: AbortController | null = null

    // Adopt the cached node for this exact key; if the key has none, clear any
    // stale node from the previous workdir so it never leaks across contexts.
    const cached = contentCache.get(cacheKey)
    setContent(cached)

    const load = async (isInitialMount: boolean) => {
      if (tickInFlight) return
      if (!isInitialMount && typeof document !== 'undefined' && document.hidden) return

      // Coalesce with an in-flight prewarm/fetch for the exact same key, except
      // when an interactive zone received a live plugin.ui_state revision push.
      const forceFresh = interactive && pluginRevision > 0
      const existing = inFlightContent.get(cacheKey)
      if (existing && !forceFresh) {
        tickInFlight = true
        try {
          const node = await existing
          if (!cancelled && node !== undefined) setContent(node)
        } catch {
          // Keep last rendered content.
        } finally {
          tickInFlight = false
        }
        return
      }

      const freshMs = refreshMs && refreshMs > 0 ? refreshMs : DEFAULT_CONTENT_FRESH_MS
      const fetchedAt = contentFetchedAt.get(cacheKey)
      if (
        !interactive &&
        isInitialMount &&
        cached !== undefined &&
        fetchedAt !== undefined &&
        Date.now() - fetchedAt < freshMs
      ) {
        return
      }

      tickInFlight = true
      const controller = new AbortController()
      activeController = controller
      try {
        const node = await fetchContentSource(
          pluginId,
          method,
          itemId,
          context,
          cacheKey,
          controller.signal,
          interactive,
          forceFresh,
        )
        if (!cancelled && node !== undefined) {
          setContent(node)
        }
      } catch {
        // Keep the last rendered content — a failing source must not blank the zone.
      } finally {
        if (activeController === controller) activeController = null
        tickInFlight = false
      }
    }

    void load(pluginRevision === 0)
    if (!refreshMs || refreshMs <= 0) {
      return () => {
        cancelled = true
        activeController?.abort()
      }
    }
    const timer = window.setInterval(() => void load(false), refreshMs)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      activeController?.abort()
    }
  }, [
    pluginId,
    method,
    itemId,
    refreshMs,
    providerId,
    modelId,
    tabId,
    sessionId,
    workdir,
    projectId,
    projectName,
    cacheKey,
    interactive,
    pluginRevision,
  ])

  return content
}

function extractValuesWithSession(
  publishedValues: Record<string, unknown>,
  pluginId: string,
  itemId: string,
  sessionId?: string,
) {
  const values = extractScopedValues(publishedValues, pluginId, itemId)
  if (sessionId) {
    const sessionPrefix = `${pluginId}:${itemId}:${sessionId}:`
    for (const [k, v] of Object.entries(publishedValues)) {
      if (k.startsWith(sessionPrefix)) values[k.slice(sessionPrefix.length)] = v
    }
  }
  return values
}

function DynamicPluginComponent({
  comp,
  context,
  interactive,
}: {
  comp: PluginUiComponent
  context: PluginActionContext
  interactive: boolean
}) {
  const publishedValues = usePluginUiStore((state) => state.values)
  const pluginId = comp.pluginId ?? 'unknown'
  const values = extractValuesWithSession(publishedValues, pluginId, comp.id, context.sessionId)
  const sourced = useContentSource(comp.contentSource, comp.pluginId, comp.id, context, interactive)
  const node: DeclarativeNode = sourced ?? (values['content'] as DeclarativeNode) ?? comp.component

  return <DeclarativeRenderer node={node} values={values} context={{ ...context, pluginId: comp.pluginId }} />
}

function DynamicPluginOverride({
  override,
  fallback,
  context,
  interactive,
}: {
  override: PluginUiOverride
  fallback: ReactNode
  context: PluginActionContext
  interactive: boolean
}) {
  const publishedValues = usePluginUiStore((state) => state.values)
  const pluginId = override.pluginId ?? 'unknown'
  const values = extractValuesWithSession(publishedValues, pluginId, override.id, context.sessionId)
  const sourced = useContentSource(override.contentSource, override.pluginId, override.id, context, interactive)

  // If the active panel or tab published updated content directly into state under pluginId or override.id, prioritize it
  const node: DeclarativeNode = sourced ?? (values['content'] as DeclarativeNode) ?? override.replacement

  if (!node) return <>{fallback}</>

  return (
    <DeclarativeRenderer
      node={node}
      values={values}
      context={{ ...context, pluginId: override.pluginId, tabId: override.id }}
    />
  )
}

interface ErrorBoundaryProps {
  fallback?: ReactNode
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

class PluginErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  override componentDidCatch(error: unknown) {
    console.error('PluginZone caught rendering error:', error)
  }

  override render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null
    }
    return this.props.children
  }
}

export interface PluginZoneProps {
  id: PluginZoneId
  context?: PluginActionContext
  children?: ReactNode
  className?: string
}

export function PluginZone({ id, context = {}, children, className }: PluginZoneProps) {
  const { contributions } = usePlugins()
  const ancestors = useContext(PluginZoneAncestorsContext)
  // A plugin emitting a `pluginZone` for a zone it contributes to (or two
  // plugins nesting each other's zones) would recurse forever: a zone already
  // being rendered higher in the tree is not rendered again.
  const cyclic = ancestors.includes(id)
  // Stable identity, so a consumer's effect does not re-run on every render.
  const descendantZones = useMemo(() => [...ancestors, id], [ancestors, id])

  const { beforeComponents, insideComponents, afterComponents, override } = useMemo(() => {
    const rawComponents = contributions.components ?? []
    const components = rawComponents.filter(
      (comp: PluginUiComponent) => comp.zone === id && isContributionVisible(comp.visibleWhen, context),
    )

    // Sort components by order ascending (default 50)
    components.sort((a: PluginUiComponent, b: PluginUiComponent) => (a.order ?? 50) - (b.order ?? 50))

    const before: PluginUiComponent[] = []
    const inside: PluginUiComponent[] = []
    const after: PluginUiComponent[] = []

    for (const comp of components) {
      const pos = comp.position ?? 'inside'
      if (pos === 'before') before.push(comp)
      else if (pos === 'after') after.push(comp)
      else inside.push(comp)
    }

    const rawOverrides = contributions.overrides ?? []
    const overrides = rawOverrides.filter(
      (ov: PluginUiOverride) => ov.zone === id && isContributionVisible(ov.visibleWhen, context),
    )

    // Highest order override wins, sorted ascending so last is highest
    overrides.sort((a: PluginUiOverride, b: PluginUiOverride) => (a.order ?? 50) - (b.order ?? 50))
    const winningOverride = overrides.length > 0 ? overrides[overrides.length - 1] : undefined

    return {
      beforeComponents: before,
      insideComponents: inside,
      afterComponents: after,
      override: winningOverride,
    }
  }, [contributions.components, contributions.overrides, id, context])

  const interactive = INTERACTIVE_ZONES.has(id)

  const renderComponent = (comp: PluginUiComponent) => (
    <PluginErrorBoundary key={`${comp.pluginId ?? 'unknown'}:${comp.id}`}>
      <DynamicPluginComponent comp={comp} context={context} interactive={interactive} />
    </PluginErrorBoundary>
  )

  // Determine native/replaced content
  let mainContent: ReactNode = children

  if (cyclic) {
    // Never render a zone inside itself, nor let a nested node re-enter an
    // ancestor zone: the contributions would recurse until the stack blows.
    return null
  }

  if (override) {
    if (override.mode === 'hide') {
      mainContent = null
    } else if (override.mode === 'replace' && (override.replacement || override.contentSource)) {
      mainContent = (
        <PluginErrorBoundary fallback={children}>
          <DynamicPluginOverride override={override} fallback={children} context={context} interactive={interactive} />
        </PluginErrorBoundary>
      )
    }
  }

  const hasAnyContent =
    beforeComponents.length > 0 || afterComponents.length > 0 || insideComponents.length > 0 || mainContent !== null

  if (!hasAnyContent) return null

  return (
    <PluginZoneAncestorsContext.Provider value={descendantZones}>
      <div className={className} data-plugin-zone={id}>
        {beforeComponents.map(renderComponent)}
        {mainContent}
        {insideComponents.map(renderComponent)}
        {afterComponents.map(renderComponent)}
      </div>
    </PluginZoneAncestorsContext.Provider>
  )
}
