import { ScrollArea } from './ScrollArea'
import { useState, useRef, useEffect, useCallback, useImperativeHandle, forwardRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useFloatingPanel } from '../../hooks/useFloatingPanel'
import { getSlashAtCursor, getSlashParamAtCursor } from '../../lib/getSlashAtCursor'
import { SCOPE_LABELS } from '../../lib/workflow-scope'
import { SETTINGS_KEYS } from '../../lib/resources'
import { useSetting } from '../../hooks/useSetting'
import { useLocalizedString } from '../../hooks/useLocalizedString'
import type { WorkflowInfo } from '../../lib/parse-slash-command'
import type { CommandInfo } from '../../lib/parse-slash-command'
import type { WorkflowScope } from '@shared/types.js'
import { useT } from '../../hooks/useT'

export interface SkillSlashInfo {
  id: string
  name: string
  description?: string
}

export type SlashSuggestion =
  | { type: 'workflow'; id: string; name: string; scope: WorkflowScope; paramCount: number }
  | { type: 'command'; id: string; name: string; paramCount: number }
  | { type: 'skill'; id: string; name: string; description?: string }
  | { type: 'param'; id: string; name: string; description?: string }

interface SlashAutocompleteProps {
  text: string
  cursorPos: number
  workflows: WorkflowInfo[]
  commands: CommandInfo[]
  skills?: SkillSlashInfo[]
  onSelect: (suggestion: SlashSuggestion, startIndex: number) => void
  /**
   * When provided, the dropdown renders into a portal fixed to this anchor
   * element instead of absolutely inside the composer, escaping overflow-hidden
   * ancestors (modal bodies, scroll areas). Omit for the in-flow chat behavior.
   */
  anchorRef?: RefObject<HTMLElement | null>
}

export interface SlashAutocompleteHandle {
  handleKeyDown: (e: React.KeyboardEvent) => boolean
}

const SlashAutocomplete = forwardRef<SlashAutocompleteHandle, SlashAutocompleteProps>(function SlashAutocomplete(
  { text, cursorPos, workflows, commands, skills = [], onSelect, anchorRef },
  ref,
) {
  const t = useT()
  const localize = useLocalizedString()
  const formatText = (value?: string | { en: string; fr: string }): string | undefined =>
    value === undefined ? undefined : typeof value === 'string' ? value : localize(value)
  const slash = getSlashAtCursor(text, cursorPos)
  const paramMatch = slash ? null : getSlashParamAtCursor(text, cursorPos)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const itemsRef = useRef<(HTMLButtonElement | null)[]>([])
  const selectedIndexRef = useRef(0)
  const suggestionsRef = useRef<SlashSuggestion[]>([])

  useEffect(() => {
    selectedIndexRef.current = selectedIndex
  }, [selectedIndex])

  useEffect(() => {
    suggestionsRef.current = suggestions
  })

  const resolveParamMeta = (match: NonNullable<typeof paramMatch>): { name: string; description?: string } | null => {
    const cmdParam = commands.find((c) => c.id === match.commandId)?.parameters?.[match.paramIndex]
    if (cmdParam) {
      const description = formatText(cmdParam.description)
      return { name: formatText(cmdParam.label) ?? cmdParam.name, ...(description ? { description } : {}) }
    }
    const wfParam = workflows.find((w) => w.id === match.commandId)?.parameters?.[match.paramIndex]
    return wfParam ? { name: wfParam.label || wfParam.id, description: wfParam.description } : null
  }

  const resolveParamOptions = (
    match: NonNullable<typeof paramMatch>,
  ): { value: string; label?: string; description?: string }[] => {
    const cmd = commands.find((c) => c.id === match.commandId)
    if (cmd?.parameters?.length) {
      return (cmd.parameters[match.paramIndex]?.options ?? []).map((opt) => {
        const description = formatText(opt.description)
        return {
          value: opt.value,
          label: formatText(opt.label) ?? opt.value,
          ...(description ? { description } : {}),
        }
      })
    }
    const wf = workflows.find((w) => w.id === match.commandId)
    if (wf?.parameters?.length) {
      const sorted = [...wf.parameters].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      return (sorted[match.paramIndex]?.options ?? []).map((opt) => ({ value: opt, label: opt }))
    }
    return []
  }

  const paramHeader = (() => {
    if (!paramMatch) return null
    if (resolveParamOptions(paramMatch).length === 0) return null
    return resolveParamMeta(paramMatch)
  })()

  const activeMatch = slash ?? paramMatch
  const query = slash?.query ?? ''
  const suggestions: SlashSuggestion[] = (() => {
    if (slash) {
      const q = query.toLowerCase()
      const wf: SlashSuggestion[] = workflows
        .filter((w) => w.id.toLowerCase().includes(q) || w.name.toLowerCase().includes(q))
        .map((w) => ({
          type: 'workflow' as const,
          id: w.id,
          name: w.name,
          scope: w.scope,
          paramCount: (w.parameters ?? []).length,
        }))
      const cmd: SlashSuggestion[] = commands
        .filter((c) => c.id.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
        .map((c) => ({
          type: 'command' as const,
          id: c.id,
          name: c.name,
          paramCount: c.parameters?.length ?? c.paramNames?.length ?? 0,
        }))
      const skl: SlashSuggestion[] = skills
        .filter(
          (s) =>
            s.id.toLowerCase().includes(q) ||
            s.name.toLowerCase().includes(q) ||
            (s.description && s.description.toLowerCase().includes(q)),
        )
        .map((s) => ({
          type: 'skill' as const,
          id: s.id,
          name: s.name,
          description: s.description,
        }))
      return [...wf, ...cmd, ...skl]
    }

    if (paramMatch) {
      const q = paramMatch.query.toLowerCase()
      return resolveParamOptions(paramMatch)
        .filter(
          (opt) =>
            !q ||
            opt.value.toLowerCase().includes(q) ||
            (opt.label ? opt.label.toLowerCase().includes(q) : false) ||
            (opt.description ? opt.description.toLowerCase().includes(q) : false),
        )
        .map((opt) => ({
          type: 'param' as const,
          id: opt.value,
          name: opt.label ?? opt.value,
          ...(opt.description ? { description: opt.description } : {}),
        }))
    }

    return []
  })()

  // Reset selection when suggestions change
  useEffect(() => {
    setSelectedIndex(0)
    selectedIndexRef.current = 0
  }, [suggestions.length])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent): boolean => {
      if (!activeMatch || suggestions.length === 0) return false

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault()
          setSelectedIndex((i) => {
            const next = Math.min(i + 1, suggestions.length - 1)
            itemsRef.current[next]?.scrollIntoView({ block: 'nearest' })
            return next
          })
          return true
        case 'ArrowUp':
          e.preventDefault()
          setSelectedIndex((i) => {
            const next = Math.max(i - 1, 0)
            itemsRef.current[next]?.scrollIntoView({ block: 'nearest' })
            return next
          })
          return true
        case 'Enter':
        case 'Tab': {
          const sel = suggestions[selectedIndexRef.current]
          if (sel) {
            e.preventDefault()
            onSelect(sel, activeMatch.startIndex)
            return true
          }
          return false
        }
        case 'Escape':
          e.preventDefault()
          // Parent handles closing
          return true
      }
      return false
    },
    [activeMatch, suggestions, onSelect],
  )

  useImperativeHandle(ref, () => ({ handleKeyDown }), [handleKeyDown])

  const { panelRef, layout } = useFloatingPanel(anchorRef, !!activeMatch && suggestions.length > 0)
  const isFullscreen = useSetting(SETTINGS_KEYS.DISPLAY_FULLSCREEN_SLASH_COMMAND, 'false').value === 'true'

  if (!activeMatch || suggestions.length === 0) return null

  const itemsMarkup = (
    <div>
      {paramHeader && (
        <div className="px-3 py-1.5 border-b border-border/60 text-[11px] text-text-muted flex items-start gap-2">
          <span className="font-mono font-medium text-text-secondary shrink-0">{paramHeader.name}</span>
          {paramHeader.description ? (
            <span className="whitespace-normal break-words">{paramHeader.description}</span>
          ) : null}
        </div>
      )}
      {suggestions.map((item, index) => (
        <button
          key={`${item.type}-${item.id}-${item.type === 'workflow' ? item.scope : ''}`}
          ref={(el) => {
            itemsRef.current[index] = el
          }}
          role="option"
          aria-selected={index === selectedIndex}
          className={`w-full text-left px-3 py-2 flex items-start gap-2 text-sm ${
            index === selectedIndex ? 'bg-accent-primary/20 text-text-primary' : 'text-text-muted hover:bg-bg-tertiary'
          }`}
          onClick={() => {
            if (activeMatch) onSelect(item, activeMatch.startIndex)
          }}
        >
          <span
            className={`font-medium shrink-0 ${
              item.type === 'param'
                ? 'font-mono text-accent-primary'
                : item.type === 'workflow'
                  ? 'text-accent-primary'
                  : item.type === 'skill'
                    ? 'text-accent-success'
                    : 'text-accent-warning'
            }`}
          >
            {item.type === 'param' ? item.id : `/${item.id}`}
          </span>
          <span className="flex-1 min-w-0 whitespace-normal break-words">
            {item.type === 'param'
              ? item.description
                ? `${item.name !== item.id ? `${item.name} — ` : ''}${item.description}`
                : item.name !== item.id
                  ? item.name
                  : ''
              : item.name}
          </span>
          {item.type === 'workflow' && (
            <span className="text-[10px] text-text-muted bg-bg-tertiary px-1.5 py-0.5 rounded whitespace-nowrap">
              {SCOPE_LABELS[item.scope]}
            </span>
          )}
          {item.type === 'skill' && (
            <span className="text-[10px] text-text-muted bg-bg-tertiary px-1.5 py-0.5 rounded whitespace-nowrap">
              {t({ en: 'Skill', fr: 'Compétence' })}
            </span>
          )}
          {item.type !== 'skill' && item.type !== 'param' && item.paramCount > 0 && (
            <span className="text-[10px] text-text-muted bg-bg-tertiary px-1.5 py-0.5 rounded">
              {item.paramCount}{' '}
              {t(
                { en: { one: 'param', other: 'params' }, fr: { one: 'paramètre', other: 'paramètres' } },
                { count: item.paramCount },
              )}
            </span>
          )}
        </button>
      ))}
    </div>
  )

  const isParamPopup = Boolean(paramMatch)
  const preferredWidth = (baseWidth?: number) => {
    if (!isParamPopup) return baseWidth
    const viewportCap = typeof window !== 'undefined' ? Math.max(240, window.innerWidth - 24) : 560
    const target = Math.min(560, viewportCap)
    return baseWidth !== undefined ? Math.max(baseWidth, target) : target
  }
  const clampedLeft = (baseLeft: number, width: number | undefined) => {
    if (!isParamPopup || width === undefined || typeof window === 'undefined') return baseLeft
    return Math.max(12, Math.min(baseLeft, window.innerWidth - width - 12))
  }

  if (isFullscreen) {
    const targetTop = (() => {
      if (typeof document !== 'undefined') {
        const topHeader = document.querySelector('header')
        if (topHeader) {
          return Math.round(topHeader.getBoundingClientRect().bottom + 10)
        }
      }
      return 42
    })()

    if (anchorRef) {
      const popupWidth = preferredWidth(layout?.width)
      const panel = (
        <div
          ref={panelRef}
          role="listbox"
          className="fixed z-[100]"
          style={{
            top: targetTop,
            left: clampedLeft(layout?.left ?? 12, popupWidth),
            width: popupWidth,
            bottom: window.innerHeight - (layout?.top ?? 0) + 8,
          }}
        >
          <div className="bg-bg-secondary border border-border rounded-lg shadow-2xl h-full flex flex-col overflow-hidden">
            <ScrollArea className="flex-1 h-full max-h-none">{itemsMarkup}</ScrollArea>
          </div>
        </div>
      )
      return createPortal(panel, document.body)
    }

    const baseRect = containerRef.current?.getBoundingClientRect()
    const popupWidth = preferredWidth(baseRect?.width)
    return (
      <div
        ref={containerRef}
        className="fixed z-50 left-2 right-2 md:left-auto md:right-auto"
        style={{
          top: `${targetTop}px`,
          bottom: '84px',
          left: baseRect ? clampedLeft(baseRect.left, popupWidth) : undefined,
          width: baseRect ? popupWidth : undefined,
          ...(isParamPopup ? { maxWidth: 'min(560px, calc(100vw - 24px))' } : {}),
        }}
        role="listbox"
      >
        <div className="bg-bg-secondary border border-border rounded-lg shadow-2xl h-full flex flex-col overflow-hidden">
          <ScrollArea className="flex-1 h-full max-h-none">{itemsMarkup}</ScrollArea>
        </div>
      </div>
    )
  }

  if (anchorRef) {
    const popupWidth = preferredWidth(layout?.width)
    const panel = (
      <div
        ref={panelRef}
        role="listbox"
        className="fixed z-[100]"
        style={{ top: layout?.top ?? 0, left: clampedLeft(layout?.left ?? 12, popupWidth), width: popupWidth }}
      >
        <div className="bg-bg-secondary border border-border rounded-lg shadow-2xl max-h-64 flex flex-col overflow-hidden">
          <ScrollArea className="max-h-64">{itemsMarkup}</ScrollArea>
        </div>
      </div>
    )
    return createPortal(panel, document.body)
  }

  return (
    <div
      ref={containerRef}
      className="absolute bottom-full left-0 mb-2 z-50 min-w-full w-max max-w-[min(560px,calc(100vw-24px))]"
      role="listbox"
    >
      <div className="bg-bg-secondary border border-border rounded-lg shadow-2xl max-h-64 flex flex-col overflow-hidden">
        <ScrollArea className="max-h-64">{itemsMarkup}</ScrollArea>
      </div>
    </div>
  )
})

export { SlashAutocomplete }
