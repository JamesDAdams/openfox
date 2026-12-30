import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { OverlayScrollbarsComponentRef } from 'overlayscrollbars-react'
import type { DisplayItem } from './groupMessages.js'
import { ChatMessage } from './ChatMessage'
import { AssistantMessage } from './AssistantMessage'
import { ActivityLine } from './ActivityLine'
import { groupActivityTurns, type ActivityFeedItem } from './activity-turn'
import { SubAgentContainer } from './SubAgentContainer'
import { ScriptRunContainer } from './ScriptRunContainer'
import { FeedDivider } from './FeedDivider'
import { FEED_REVEAL_EVENT } from './feed-window'
import { useDisplaySettings } from '../../hooks/useDisplaySettings'
import { useSessionScope, useScopedPaneState } from '../../stores/session/session-scope'
import type { PendingPathConfirmation } from '../../stores/session/types'
import { useT } from '../../hooks/useT'

const ITEM_CONTAINMENT_STYLE = { contentVisibility: 'auto', containIntrinsicSize: 'auto 200px' } as const
const DEFAULT_PLACEHOLDER_HEIGHT_PX = 160
const MIN_PLACEHOLDER_HEIGHT_PX = 24
const MAX_PLACEHOLDER_HEIGHT_PX = 800

// Bottom-anchored virtualization: only the most recent items are mounted at
// load, older items are revealed in batches as the user scrolls up.
const INITIAL_RENDER_COUNT = 30
const REVEAL_BATCH_SIZE = 20
const REVEAL_MARGIN = 10
const BULK_APPEND_THRESHOLD = 5
// How close to the top the feed has to get before older items are revealed.
// A "scrollTop === 0" trigger is useless: the feed is pinned to the bottom, so
// reaching the hard stop means traversing every placeholder first — and the
// unmounted hint is already visible well before that.
const REVEAL_TOP_THRESHOLD_PX = 240
const REVEAL_SENTINEL_MARGIN_PX = 600

interface ChatFeedItemsProps {
  displayItems: DisplayItem[]
  highlightedMessageId?: string | null
  sessionId?: string | null
  scrollContainerRef?: React.RefObject<OverlayScrollbarsComponentRef<'div'> | null>
  /**
   * Whether auto-scroll is currently pinned to the newest items. This is the
   * authoritative "is the user following the stream?" signal: it is already
   * false whenever the user scrolls into history, and — unlike a scroll
   * position check — it is not tripped by auto-scroll's own programmatic
   * scrolls or by content growing between two animation frames.
   */
  isAutoScrollActive?: boolean
  showThinking?: boolean
  showVerboseToolOutput?: boolean
  showStats?: boolean
  showAgentDefinitions?: boolean
  showWorkflowBars?: boolean
  /**
   * Overrides the feedVirtualization setting for the windowing (hint,
   * placeholders, reveal triggers). Containment still follows the setting.
   * Top-anchored views (readonly full history) pass false: they open at
   * scrollTop 0, where the bottom-anchored "scroll up to load older" reveal
   * can never fire.
   */
  virtualization?: boolean
}

type FeedRenderItem = DisplayItem | ActivityFeedItem

function itemKey(item: FeedRenderItem): string {
  if (item.type === 'context-divider') return `ctx-${item.windowSequence}`
  if (item.type === 'subagent') return item.messages[0]?.id ?? item.subAgentId
  if (item.type === 'script') return `script-${item.scriptRunId}`
  if (item.type === 'activity') return `activity-${item.id}`
  return item.message.id
}

const EMPTY_CONFIRMATIONS: PendingPathConfirmation[] = []

export const ChatFeedItems = memo(function ChatFeedItems({
  displayItems,
  highlightedMessageId = null,
  sessionId,
  scrollContainerRef,
  isAutoScrollActive = true,
  showThinking = true,
  showVerboseToolOutput = true,
  showStats = true,
  showAgentDefinitions = true,
  showWorkflowBars = true,
  virtualization,
}: ChatFeedItemsProps) {
  const t = useT()
  const { feedVirtualization, compactActivityLine } = useDisplaySettings()
  const scopeId = useSessionScope()
  const pendingConfirmations = useScopedPaneState(
    scopeId,
    (pane) => pane.pendingPathConfirmations,
    (state) => state.pendingPathConfirmations,
    EMPTY_CONFIRMATIONS,
  )
  const pendingIds = useMemo(
    () => new Set((pendingConfirmations ?? []).map((c) => c.callId.replace(/-\d+$/, ''))),
    [pendingConfirmations],
  )
  const items: FeedRenderItem[] = useMemo(
    () => (compactActivityLine ? groupActivityTurns(displayItems, pendingIds) : displayItems),
    [displayItems, compactActivityLine, pendingIds],
  )
  const totalItems = items.length
  const windowing = virtualization ?? feedVirtualization
  // Absolute index of the first mounted item. New items appended at the end
  // (streaming) keep the window stable — only the reveal moves it up.
  const [startIndex, setStartIndex] = useState(() => Math.max(0, totalItems - INITIAL_RENDER_COUNT))
  const [placeholderHeight, setPlaceholderHeight] = useState(DEFAULT_PLACEHOLDER_HEIGHT_PX)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const prevItemCountRef = useRef(items.length)
  const userScrolledRef = useRef(false)
  const anchorRef = useRef<{ index: number; offsetTop: number } | null>(null)
  const displayStart = windowing ? startIndex : 0
  const itemContainmentStyle = !windowing && feedVirtualization ? ITEM_CONTAINMENT_STYLE : undefined
  const placeholderStyle = { minHeight: `${placeholderHeight}px` }
  const placeholderHeightRef = useRef(placeholderHeight)
  placeholderHeightRef.current = placeholderHeight

  const getViewport = useCallback(
    () => scrollContainerRef?.current?.osInstance?.()?.elements().viewport ?? null,
    [scrollContainerRef],
  )

  const captureAnchor = useCallback(() => {
    const viewport = getViewport()
    if (!viewport) return
    const viewportTop = viewport.getBoundingClientRect().top
    const items = viewport.querySelectorAll<HTMLElement>('[data-item-index]')
    for (const el of items) {
      const rect = el.getBoundingClientRect()
      if (rect.bottom > viewportTop) {
        const idx = Number(el.dataset.itemIndex)
        if (!Number.isNaN(idx)) {
          anchorRef.current = { index: idx, offsetTop: rect.top - viewportTop }
          return
        }
      }
    }
  }, [getViewport])

  const startIndexRef = useRef(startIndex)
  startIndexRef.current = startIndex

  const revealBatch = useCallback(() => {
    if (startIndexRef.current <= 0) return
    captureAnchor()
    setStartIndex((index) => Math.max(0, index - REVEAL_BATCH_SIZE))
  }, [captureAnchor])

  const shouldRevealOnViewport = useCallback((viewport: HTMLElement): boolean => {
    if (viewport.scrollTop <= REVEAL_TOP_THRESHOLD_PX) return true
    if (viewport.clientHeight > 0 && sentinelRef.current) {
      if (
        viewport.scrollHeight > viewport.clientHeight &&
        viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 20
      ) {
        return false
      }
      const sentinelTop = sentinelRef.current.getBoundingClientRect().top
      const viewportTop = viewport.getBoundingClientRect().top
      return sentinelTop >= viewportTop - REVEAL_SENTINEL_MARGIN_PX
    }
    return false
  }, [])

  const prevSessionIdRef = useRef(sessionId)

  // Reset the virtual window when switching sessions.
  useEffect(() => {
    if (!windowing) return
    if (prevSessionIdRef.current !== sessionId) {
      prevSessionIdRef.current = sessionId
      anchorRef.current = null
      setPlaceholderHeight(DEFAULT_PLACEHOLDER_HEIGHT_PX)
    }
    setStartIndex(Math.max(0, items.length - INITIAL_RENDER_COUNT))
    userScrolledRef.current = false
  }, [sessionId, windowing])

  // Re-anchor the window to the newest items. This has to cover three cases:
  // a bulk history load, a session that started empty and grew by single
  // streaming appends (where the initial `totalItems - INITIAL_RENDER_COUNT`
  // was clamped to 0 and would otherwise never establish a window), and a
  // window that drifted past the render count as items accumulated.
  // Only while the feed follows the bottom: re-anchoring under a reader who
  // scrolled into history would yank the viewport away.
  useEffect(() => {
    const prev = prevItemCountRef.current
    prevItemCountRef.current = items.length
    if (!windowing) return
    if (!isAutoScrollActive) return
    const length = items.length
    if (length <= prev) return
    const bulkAppend = length - prev >= BULK_APPEND_THRESHOLD
    setStartIndex((current) => {
      const drifted = length - current > INITIAL_RENDER_COUNT
      if (!bulkAppend && !drifted) return current
      return Math.max(0, length - INITIAL_RENDER_COUNT)
    })
  }, [items.length, windowing, isAutoScrollActive])

  // Clamp when items are removed (truncation, session switch).
  useEffect(() => {
    if (!windowing) return
    if (startIndex > 0 && startIndex >= items.length) {
      anchorRef.current = null
      setStartIndex(Math.max(0, items.length - INITIAL_RENDER_COUNT))
    }
  }, [items.length, startIndex, windowing])

  useLayoutEffect(() => {
    const anchor = anchorRef.current
    anchorRef.current = null
    if (!anchor) return
    const viewport = getViewport()
    if (!viewport) return
    const el = viewport.querySelector<HTMLElement>(`[data-item-index="${anchor.index}"]`)
    if (!el) return
    const viewportTop = viewport.getBoundingClientRect().top
    const delta = el.getBoundingClientRect().top - viewportTop - anchor.offsetTop
    if (Math.abs(delta) > 0.5) {
      viewport.scrollTop += delta
    }
  }, [displayStart, placeholderHeight, getViewport])

  useEffect(() => {
    if (!windowing || displayStart <= 0 || !isAutoScrollActive) return
    const parent = sentinelRef.current?.parentElement
    if (!parent) return

    const updateEstimate = () => {
      if (userScrolledRef.current) return
      const mounted = parent.querySelectorAll<HTMLElement>('[data-item-index]:not([data-placeholder])')
      if (mounted.length < 5) return
      let totalHeight = 0
      for (const el of mounted) {
        totalHeight += el.getBoundingClientRect().height
      }
      if (totalHeight <= 0) return
      const avg = Math.round(
        Math.min(MAX_PLACEHOLDER_HEIGHT_PX, Math.max(MIN_PLACEHOLDER_HEIGHT_PX, totalHeight / mounted.length)),
      )
      if (Math.abs(avg - placeholderHeightRef.current) > 4) {
        setPlaceholderHeight(avg)
      }
    }

    updateEstimate()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateEstimate)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [windowing, displayStart, isAutoScrollActive])

  useEffect(() => {
    if (!windowing) return
    if (startIndex <= 0 || typeof IntersectionObserver === 'undefined') return
    const sentinel = sentinelRef.current
    if (!sentinel) return
    const viewport = getViewport()
    const observer = new IntersectionObserver(
      (entries) => {
        if (scrollContainerRef && !userScrolledRef.current && isAutoScrollActive) return
        if (entries.some((entry) => entry.isIntersecting)) {
          revealBatch()
        }
      },
      { root: viewport, rootMargin: `${REVEAL_SENTINEL_MARGIN_PX}px 0px 0px 0px` },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [startIndex, windowing, getViewport, scrollContainerRef, isAutoScrollActive, revealBatch])

  useEffect(() => {
    if (!windowing) return
    // Resolve the viewport inside the handler, not while attaching. The
    // OverlayScrollbars instance is created in a passive effect of the feed's
    // ScrollArea, and React runs child effects first — so at attach time
    // `osInstance()` is still undefined and the listener would silently never
    // be added. A capture listener on the document sees every scroll event,
    // including the feed viewport's (scroll events do not bubble).
    const onScroll = (event: Event) => {
      const viewport = getViewport()
      if (!viewport || event.target !== viewport) return
      if (
        viewport.scrollTop > REVEAL_TOP_THRESHOLD_PX &&
        (!isAutoScrollActive || (viewport.clientHeight === 0 && viewport.scrollHeight === 0))
      ) {
        userScrolledRef.current = true
      }
      if (startIndexRef.current > 0 && shouldRevealOnViewport(viewport)) {
        revealBatch()
      }
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => document.removeEventListener('scroll', onScroll, { capture: true })
  }, [getViewport, shouldRevealOnViewport, revealBatch, windowing, isAutoScrollActive])

  useEffect(() => {
    if (!windowing) return
    if (startIndex <= 0 || !userScrolledRef.current) return
    const viewport = getViewport()
    if (viewport && shouldRevealOnViewport(viewport)) {
      revealBatch()
    }
  }, [startIndex, getViewport, shouldRevealOnViewport, revealBatch, windowing])

  // Timeline navigation: reveal up to a target index when asked. This is the
  // only active reveal path — highlightedMessageId (ChatFeedItems) has no
  // non-null caller today, so any future highlight must reveal the target via
  // this event first (see PlanPanel's MessageList usage).
  useEffect(() => {
    if (!windowing) return
    const onRevealRequest = (event: Event) => {
      const index = (event as CustomEvent<{ index: number }>).detail?.index
      if (typeof index !== 'number') return
      const target = Math.max(0, index - REVEAL_MARGIN)
      if (target >= startIndexRef.current) return
      captureAnchor()
      setStartIndex((current) => Math.min(current, target))
    }
    window.addEventListener(FEED_REVEAL_EVENT, onRevealRequest)
    return () => window.removeEventListener(FEED_REVEAL_EVENT, onRevealRequest)
  }, [windowing, captureAnchor])

  const visibleItems = items.slice(displayStart)

  return (
    <>
      {displayStart > 0 && (
        <>
          <div
            className="flex items-center justify-center gap-2 py-3 text-xs text-text-muted"
            data-testid="feed-unmounted-hint"
          >
            {t(
              {
                en: { one: 'Scroll up to load {{count}} older item', other: 'Scroll up to load {{count}} older items' },
                fr: {
                  one: 'Faites défiler vers le haut pour charger {{count}} élément plus ancien',
                  other: 'Faites défiler vers le haut pour charger {{count}} éléments plus anciens',
                },
              },
              { count: displayStart },
            )}
          </div>
          {Array.from({ length: displayStart }, (_, i) => (
            <div key={`ph-${i}`} data-item-index={i} data-placeholder style={placeholderStyle} />
          ))}
          <div ref={sentinelRef} data-testid="feed-sentinel" style={{ height: 1 }} />
        </>
      )}
      {visibleItems.map((item, index) => {
        const displayIndex = displayStart + index
        if (item.type === 'context-divider') {
          return (
            <div key={itemKey(item)} data-item-index={displayIndex} className="feed-item px-2 @md:px-4">
              <FeedDivider label={t({ en: 'Earlier context summarized', fr: 'Contexte antérieur résumé' })} />
            </div>
          )
        }

        if (item.type === 'subagent') {
          const groupIsStreaming = item.messages.some((m) => m.isStreaming)
          return (
            <div
              key={itemKey(item)}
              data-item-index={displayIndex}
              className="px-2 @md:px-4"
              style={itemContainmentStyle}
            >
              <SubAgentContainer
                messages={item.messages}
                subAgentType={item.subAgentType}
                subAgentId={item.subAgentId}
                isStreaming={groupIsStreaming}
              />
            </div>
          )
        }

        if (item.type === 'script') {
          return (
            <div
              key={itemKey(item)}
              data-item-index={displayIndex}
              className="px-2 @md:px-4"
              style={itemContainmentStyle}
            >
              <ScriptRunContainer scriptName={item.scriptName} messages={item.messages} />
            </div>
          )
        }

        if (item.type === 'activity') {
          return (
            <div
              key={itemKey(item)}
              data-item-index={displayIndex}
              className="px-2 @md:px-4"
              style={itemContainmentStyle}
            >
              <ActivityLine
                turnId={item.id}
                messages={item.messages}
                showStats={showStats}
                showThinking={showThinking}
                showVerboseToolOutput={showVerboseToolOutput}
                sessionId={sessionId ?? undefined}
              />
            </div>
          )
        }

        const message = item.message
        if (message.role === 'assistant') {
          return (
            <div
              key={itemKey(item)}
              data-item-index={displayIndex}
              className="px-2 @md:px-4"
              style={itemContainmentStyle}
            >
              <AssistantMessage
                message={message}
                showStats={showStats}
                showThinking={showThinking}
                showVerboseToolOutput={showVerboseToolOutput}
                sessionId={sessionId ?? undefined}
              />
            </div>
          )
        }

        // Script runs are real command output, not an injected agent definition —
        // they stay visible even when definitions are hidden.
        const isScriptRun = message.metadata?.type === 'script'
        const skipAutoPrompt = !showAgentDefinitions && message.messageKind === 'auto-prompt' && !isScriptRun
        const skipWorkflow =
          !showWorkflowBars && (message.messageKind === 'workflow-started' || message.messageKind === 'task-completed')
        if (skipAutoPrompt || skipWorkflow) {
          return null
        }

        return (
          <div
            key={itemKey(item)}
            data-item-index={displayIndex}
            className="px-2 @md:px-4"
            style={itemContainmentStyle}
          >
            <div
              data-message-id={message.id}
              className={highlightedMessageId === message.id ? 'rounded animate-highlight-fade' : undefined}
            >
              <ChatMessage
                message={message}
                messageId={message.id}
                sessionId={sessionId ?? undefined}
                isLastAssistantMessage={false}
              />
            </div>
          </div>
        )
      })}
    </>
  )
})
