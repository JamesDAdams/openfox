import { useState, useEffect, useRef, type ChangeEvent, type FocusEvent } from 'react'
import { useLocalizedString } from '../../hooks/useLocalizedString'
import {
  activatePluginAction,
  badgeToneClasses,
  mergeZoneContext,
  pluginIcon,
  type PluginActionContext,
} from './plugin-ui-utils'
import type { DeclarativeNode, PluginBadgeTone } from '@shared/plugin.js'
import { ChevronDownIcon } from '../shared/icons'
import { Toggle } from '../shared/Toggle'
import { Markdown } from '../shared/Markdown'
import { ansiToReact } from '../../lib/ansiParser'
import { PluginZone } from './PluginZone'

const PROGRESS_COLORS: Record<string, string> = {
  neutral: 'bg-text-muted',
  info: 'bg-accent-primary',
  success: 'bg-accent-success',
  warning: 'bg-accent-warning',
  danger: 'bg-accent-error',
}

const FILLED_BUTTON_CLASSES = {
  default: 'bg-bg-tertiary text-text-primary hover:bg-bg-primary',
  primary: 'bg-accent-primary text-white hover:bg-accent-primary/80',
  danger: 'bg-accent-error text-white hover:bg-accent-error/80',
  success: 'bg-accent-success text-white hover:bg-accent-success/80',
} as const

const GHOST_BUTTON_CLASS = 'p-2.5 rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary'
const LINK_BUTTON_CLASS = 'text-xs text-accent-primary hover:text-accent-primary/80 shrink-0'

// The pill palette is the badge palette (single source of truth in
// `badgeToneClasses`) plus a hover state on the same colors.
const PILL_BASE_CLASSES = 'px-1.5 py-0.5 shrink-0 rounded-full border text-[10px] font-mono font-medium'

const PILL_HOVER_CLASSES: Record<PluginBadgeTone, string> = {
  neutral: 'hover:bg-bg-primary',
  info: 'hover:bg-accent-primary/20',
  success: 'hover:bg-accent-success/20',
  warning: 'hover:bg-accent-warning/20',
  danger: 'hover:bg-accent-error/20',
}

function pillClasses(tone: PluginBadgeTone): string {
  return `${PILL_BASE_CLASSES} ${badgeToneClasses(tone)} ${PILL_HOVER_CLASSES[tone]}`
}

const GAP_CLASSES: Record<'none' | 'xs' | 'sm' | 'md' | 'lg', string> = {
  none: 'gap-0',
  xs: 'gap-1',
  sm: 'gap-2',
  md: 'gap-3',
  lg: 'gap-4',
}

const ALIGN_CLASSES: Record<'start' | 'center' | 'end' | 'stretch', string> = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch',
}

const JUSTIFY_CLASSES: Record<'start' | 'center' | 'end' | 'between', string> = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
  between: 'justify-between',
}

const CALLOUT_CLASSES: Record<PluginBadgeTone, string> = {
  neutral: 'bg-bg-tertiary border-border text-text-primary',
  info: 'bg-accent-primary/10 border-accent-primary/30 text-text-primary',
  success: 'bg-accent-success/10 border-accent-success/30 text-text-primary',
  warning: 'bg-accent-warning/10 border-accent-warning/30 text-text-primary',
  danger: 'bg-accent-error/10 border-accent-error/30 text-text-primary',
}

export function interpolate(text: unknown, values?: Record<string, unknown>): string {
  if (text === null || text === undefined) return ''
  const str = String(text)
  if (!values) return str
  return str.replace(/\{\{(\w+)\}\}/g, (match, key: string) => (key in values ? String(values[key]) : match))
}

export interface DeclarativeRendererProps {
  node: DeclarativeNode
  values?: Record<string, unknown>
  context?: PluginActionContext & { pluginId?: string }
}

function parseCssColor(color: string): { bg: string; text: string; border: string } {
  const trimmed = color.trim()
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) {
    const hex =
      trimmed.length === 4 ? `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}` : trimmed
    return {
      bg: `${hex}1f`,
      text: hex,
      border: `${hex}4d`,
    }
  }
  return {
    bg: `color-mix(in srgb, ${trimmed} 12%, transparent)`,
    text: trimmed,
    border: `color-mix(in srgb, ${trimmed} 30%, transparent)`,
  }
}

function DeclarativeTextField({
  node,
  isTextarea,
  values = {},
  context = {},
}: {
  node: Extract<DeclarativeNode, { type: 'input' }>
  isTextarea?: boolean
  values?: Record<string, unknown>
  context?: PluginActionContext & { pluginId?: string }
}) {
  const localize = useLocalizedString()
  const externalVal = interpolate(node.defaultValue ?? '', values)
  const [localVal, setLocalVal] = useState(externalVal)
  const isFocusedRef = useRef(false)
  const pendingExternalRef = useRef<string | null>(null)

  useEffect(() => {
    if (isFocusedRef.current) {
      // Never fight the user's typing: remember the incoming value and apply it
      // on blur instead of dropping it.
      pendingExternalRef.current = externalVal
      return
    }
    pendingExternalRef.current = null
    setLocalVal(externalVal)
  }, [externalVal])

  const releaseFocus = (typedValue: string) => {
    isFocusedRef.current = false
    const pending = pendingExternalRef.current
    pendingExternalRef.current = null
    if (pending !== null && pending !== typedValue) {
      setLocalVal(pending)
    }
  }

  const triggerAction = (action: typeof node.onChange, value: string) => {
    if (action) {
      void activatePluginAction(context.pluginId, action, { ...context, fieldId: node.id, value })
    }
  }

  const handleFocus = () => {
    isFocusedRef.current = true
  }

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const val = e.target.value
    setLocalVal(val)
    triggerAction(node.onChange, val)
  }

  const handleBlur = (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    releaseFocus(e.target.value)
    triggerAction(node.onBlur, e.target.value)
  }

  const placeholder = node.placeholder ? localize(node.placeholder) : undefined
  const disabledClass = node.disabled ? 'opacity-60 cursor-not-allowed bg-bg-secondary/80 select-none' : ''

  const lineCount = localVal ? localVal.split('\n').length : 1
  const computedRows = Math.min(Math.max(node.rows ?? 2, lineCount), 15)

  const Icon = node.icon ? pluginIcon(node.icon) : null

  return (
    <div className={`flex-1 min-w-0 ${node.className ?? ''}`}>
      {node.label && (
        <label htmlFor={node.id} className="text-xs text-text-secondary block mb-0.5">
          {localize(node.label)}
        </label>
      )}
      {isTextarea ? (
        <textarea
          id={node.id}
          rows={computedRows}
          disabled={node.disabled}
          value={localVal}
          placeholder={placeholder}
          onFocus={handleFocus}
          onChange={handleChange}
          onBlur={handleBlur}
          className={`w-full px-2.5 py-1.5 bg-bg-tertiary border border-border rounded text-xs font-mono text-text-primary focus:outline-none focus:border-accent-primary resize-y ${disabledClass}`}
        />
      ) : node.bare ? (
        <input
          id={node.id}
          type={node.inputType ?? 'text'}
          disabled={node.disabled}
          value={localVal}
          placeholder={placeholder}
          onFocus={handleFocus}
          onChange={handleChange}
          onBlur={handleBlur}
          className={`w-full bg-transparent text-sm text-text-primary outline-none font-mono placeholder-text-muted ${disabledClass}`}
        />
      ) : Icon ? (
        <div className="relative">
          <Icon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
          <input
            id={node.id}
            type={node.inputType ?? 'text'}
            disabled={node.disabled}
            value={localVal}
            placeholder={placeholder}
            onFocus={handleFocus}
            onChange={handleChange}
            onBlur={handleBlur}
            className={`w-full text-sm bg-bg-primary border border-border-default rounded pl-8 pr-2 py-1.5 text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-primary ${disabledClass}`}
          />
        </div>
      ) : (
        <input
          id={node.id}
          type={node.inputType ?? 'text'}
          disabled={node.disabled}
          value={localVal}
          placeholder={placeholder}
          onFocus={handleFocus}
          onChange={handleChange}
          onBlur={handleBlur}
          className={`w-full px-2 py-1 bg-bg-tertiary border border-border rounded text-xs text-text-primary focus:outline-none focus:border-accent-primary ${disabledClass}`}
        />
      )}
    </div>
  )
}

function DeclarativeCheckbox({
  node,
  values = {},
  context = {},
}: {
  node: Extract<DeclarativeNode, { type: 'input' }>
  values?: Record<string, unknown>
  context?: PluginActionContext & { pluginId?: string }
}) {
  const localize = useLocalizedString()
  const raw = values[node.id]
  const externalChecked = raw !== undefined ? raw === true || raw === 'true' : Boolean(node.defaultChecked)
  const [isChecked, setIsChecked] = useState(externalChecked)

  useEffect(() => {
    setIsChecked(externalChecked)
  }, [externalChecked])

  return (
    <label
      htmlFor={node.id}
      className={`inline-flex items-center gap-2 select-none text-xs text-text-primary ${
        node.disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <input
        id={node.id}
        type="checkbox"
        disabled={node.disabled}
        checked={isChecked}
        onChange={(e) => {
          const next = e.target.checked
          setIsChecked(next)
          if (node.onChange) {
            void activatePluginAction(context.pluginId, node.onChange, {
              ...context,
              fieldId: node.id,
              value: next ? 'true' : 'false',
            })
          }
        }}
        className={`w-4 h-4 rounded border-border bg-bg-tertiary text-accent-primary focus:ring-accent-primary/30 accent-accent-primary shrink-0 ${
          node.disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        }`}
      />
      {node.label && <span>{localize(node.label)}</span>}
    </label>
  )
}

function DeclarativeSelect({
  node,
  values = {},
  context = {},
}: {
  node: Extract<DeclarativeNode, { type: 'select' }>
  values?: Record<string, unknown>
  context?: PluginActionContext & { pluginId?: string }
}) {
  const localize = useLocalizedString()
  const externalVal = interpolate(node.defaultValue ?? '', values)
  const [value, setValue] = useState(externalVal)
  const isFocusedRef = useRef(false)

  useEffect(() => {
    // Keep the select in sync with refreshed panel content, but never yank the
    // value out from under an open dropdown.
    if (!isFocusedRef.current) {
      setValue(externalVal)
    }
  }, [externalVal])

  return (
    <div className="flex-1 min-w-0">
      {node.label && (
        <label htmlFor={node.id} className="text-xs text-text-secondary block mb-0.5">
          {localize(node.label)}
        </label>
      )}
      <select
        id={node.id}
        value={value}
        onFocus={() => {
          isFocusedRef.current = true
        }}
        onBlur={() => {
          isFocusedRef.current = false
        }}
        onChange={(e) => {
          const next = e.target.value
          setValue(next)
          if (node.onChange) {
            void activatePluginAction(context.pluginId, node.onChange, {
              ...context,
              fieldId: node.id,
              value: next,
            })
          }
        }}
        className="w-full px-2 py-1 bg-bg-tertiary border border-border rounded text-xs text-text-primary focus:outline-none focus:border-accent-primary cursor-pointer"
      >
        {node.options.map((option) => (
          <option key={option.value} value={option.value}>
            {localize(option.label)}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Remote avatar/logo with a round initial fallback when it cannot load. */
function DeclarativeImage({
  node,
  context,
}: {
  node: Extract<DeclarativeNode, { type: 'image' }>
  context?: PluginActionContext & { pluginId?: string }
}) {
  const localize = useLocalizedString()
  const [broken, setBroken] = useState(false)
  const alt = node.alt ?? ''
  const title = node.title ? localize(node.title) : alt || undefined
  const src = /^https?:\/\//i.test(node.src) ? node.src : ''

  if (!src || broken) {
    return (
      <span
        title={title}
        className={`inline-flex items-center justify-center shrink-0 bg-bg-tertiary text-[10px] text-text-muted ${
          node.avatar ? 'rounded-full w-5 h-5' : 'rounded w-8 h-8'
        } ${node.className ?? ''}`}
      >
        {alt.slice(0, 2).toUpperCase()}
      </span>
    )
  }

  const img = (
    <img
      src={src}
      alt={alt}
      title={title}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`object-cover shrink-0 bg-bg-tertiary ${node.avatar ? 'rounded-full w-5 h-5' : 'rounded'} ${
        node.className ?? ''
      }`}
    />
  )

  if (!node.onActivate) return img
  return (
    <button
      type="button"
      title={title}
      onClick={() => void activatePluginAction(context?.pluginId, node.onActivate, context ?? {})}
      className="shrink-0 cursor-pointer"
    >
      {img}
    </button>
  )
}

export function DeclarativeRenderer({ node, values = {}, context = {} }: DeclarativeRendererProps) {
  const localize = useLocalizedString()

  switch (node.type) {
    case 'text': {
      const action = node.action ?? node.onActivate
      const content = interpolate(localize(node.text), values)
      const isPre = Boolean(
        node.className && (node.className.includes('whitespace-pre') || node.className.includes('font-mono')),
      )
      const baseClass = node.className ?? (node.muted ? 'text-sm text-text-muted' : 'text-sm text-text-primary')
      if (action) {
        return (
          <div
            role="button"
            tabIndex={0}
            title={node.title ? localize(node.title) : undefined}
            onClick={() => void activatePluginAction(context.pluginId, action, context)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                void activatePluginAction(context.pluginId, action, context)
              }
            }}
            className={`cursor-pointer ${baseClass}`}
            style={isPre ? { whiteSpace: 'pre-wrap' } : undefined}
          >
            {content}
          </div>
        )
      }
      if (isPre) {
        return (
          <pre
            title={node.title ? localize(node.title) : undefined}
            className={`${baseClass} overflow-x-auto`}
            style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}
          >
            {content}
          </pre>
        )
      }
      return (
        <div title={node.title ? localize(node.title) : undefined} className={baseClass}>
          {content}
        </div>
      )
    }

    case 'markdown':
      return (
        <Markdown
          content={interpolate(node.text, values)}
          muted={node.muted ?? false}
          className={node.className ?? ''}
        />
      )

    case 'keyValue':
      return (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {node.items.map((item, index) => (
            <div key={index} className="contents">
              <dt className="text-text-muted">{localize(item.key)}</dt>
              <dd className="text-text-primary">{interpolate(item.value, values)}</dd>
            </div>
          ))}
        </dl>
      )

    case 'table':
      return (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border">
              {node.columns.map((column, index) => (
                <th key={index} className="text-left text-text-muted font-medium pb-1">
                  {localize(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {node.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-border/50">
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="py-0.5 text-text-primary">
                    {interpolate(cell, values)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )

    case 'progress': {
      const pct = node.max > 0 ? Math.min(100, Math.max(0, (node.value / node.max) * 100)) : 0
      const labelText = localize(node.label)
      const toneColor = PROGRESS_COLORS[node.tone ?? 'info'] ?? 'bg-accent-primary'
      return (
        <div className="w-full space-y-1.5">
          {labelText ? (
            <div className="flex justify-between text-xs text-text-muted font-mono">
              <span>{labelText}</span>
              <span>
                {node.value} / {node.max}
              </span>
            </div>
          ) : null}
          <div className="relative h-1.5 w-full rounded-full bg-bg-tertiary">
            <div className={`h-full rounded-full ${toneColor}`} style={{ width: `${pct}%` }} />
            {pct > 0 && (
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full ${toneColor} ring-2 ring-bg-secondary`}
                style={{ left: `${pct}%` }}
              />
            )}
          </div>
        </div>
      )
    }

    case 'badge': {
      const colorScheme = node.color ? parseCssColor(node.color) : undefined
      const customStyle = colorScheme
        ? {
            backgroundColor: colorScheme.bg,
            color: colorScheme.text,
            borderColor: colorScheme.border,
          }
        : undefined

      return (
        <span
          style={customStyle}
          title={node.title ? localize(node.title) : undefined}
          className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-medium whitespace-nowrap shrink-0 select-none ${
            node.color ? '' : badgeToneClasses(node.tone)
          } ${node.className ?? ''}`}
        >
          {localize(node.label)}
        </span>
      )
    }

    case 'button': {
      const Icon = node.icon ? pluginIcon(node.icon) : null
      const labelText = localize(node.label)
      const isGhost = node.variant === 'ghost'
      const isPill = node.variant === 'pill'
      const showLabel = Boolean(labelText && (!isGhost || !Icon))
      const tooltipText = node.title ? localize(node.title) : labelText
      // `tone` only tints a `pill`; the other variants already carry their own
      // colors. No tone = neutral, same default as a `badge`.
      const toneClass = isPill ? pillClasses(node.tone ?? 'neutral') : ''
      // A pill is entirely styled by `toneClass`; every other variant comes from
      // its own fixed class.
      const filledClass =
        node.variant === 'primary' || node.variant === 'danger' || node.variant === 'success'
          ? FILLED_BUTTON_CLASSES[node.variant]
          : FILLED_BUTTON_CLASSES.default
      const variantClass = isPill
        ? ''
        : isGhost
          ? `${GHOST_BUTTON_CLASS} ${!Icon ? 'px-2.5 py-1.5 text-sm' : ''}`
          : node.variant === 'link'
            ? LINK_BUTTON_CLASS
            : `gap-1.5 px-3 py-1.5 rounded text-sm font-medium ${filledClass}`
      return (
        <button
          type="button"
          disabled={node.disabled}
          title={tooltipText || undefined}
          aria-label={tooltipText || labelText || undefined}
          onClick={() => {
            if (!node.disabled) {
              void activatePluginAction(context.pluginId, node.action ?? node.onActivate, context)
            }
          }}
          className={`transition-colors inline-flex items-center justify-center shrink-0 ${
            node.disabled ? 'opacity-50 cursor-not-allowed' : ''
          } ${variantClass} ${toneClass} ${node.className ?? ''}`}
        >
          {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
          {showLabel && <span className="truncate text-xs">{labelText}</span>}
        </button>
      )
    }

    case 'divider':
      return <hr className="border-border my-2" />

    case 'stack': {
      if (node.children.length === 0) return null
      const hasCustomWidth = Boolean(
        node.className && /(?:^|\s)(w-|flex-1|flex-auto|flex-initial|flex-none|shrink)/.test(node.className),
      )
      const directionClass =
        node.direction === 'row' ? (hasCustomWidth ? 'flex flex-row' : 'flex flex-row w-full') : 'flex flex-col'
      const gapClass = GAP_CLASSES[node.gap ?? 'sm']
      const alignClass = ALIGN_CLASSES[node.align ?? 'start']
      const justifyClass = JUSTIFY_CLASSES[node.justify ?? 'start']
      return (
        <div className={`${directionClass} ${gapClass} ${alignClass} ${justifyClass} ${node.className ?? ''}`}>
          {node.children.map((child, index) => (
            <DeclarativeRenderer key={`stack-${index}-${child.type}`} node={child} values={values} context={context} />
          ))}
        </div>
      )
    }

    case 'card': {
      return (
        <div
          className={`@container rounded-lg border border-border bg-bg-secondary p-3 shadow-sm space-y-2 flex-1 min-w-0 ${
            node.className ?? ''
          }`}
        >
          {(node.title || node.subtitle) && (
            <div className="space-y-0.5">
              {node.title && <h4 className="text-sm font-semibold text-text-primary">{localize(node.title)}</h4>}
              {node.subtitle && <p className="text-xs text-text-muted">{localize(node.subtitle)}</p>}
            </div>
          )}
          <div className="space-y-2">
            {node.children.map((child, index) => (
              <DeclarativeRenderer key={`card-${index}-${child.type}`} node={child} values={values} context={context} />
            ))}
          </div>
        </div>
      )
    }

    case 'details': {
      return (
        <details className={`group mt-2 ${node.className ?? ''}`} open={node.defaultOpen}>
          <summary className="text-xs text-text-muted cursor-pointer hover:text-text-secondary list-none flex items-center gap-1 select-none">
            <ChevronDownIcon className="w-3 h-3 transition-transform group-open:rotate-180" />
            {interpolate(localize(node.title), values)}
          </summary>
          <div className="mt-3 space-y-2">
            {node.children.map((child, index) => (
              <DeclarativeRenderer key={`${index}-${child.type}`} node={child} values={values} context={context} />
            ))}
          </div>
        </details>
      )
    }

    case 'callout': {
      const Icon = node.icon ? pluginIcon(node.icon) : pluginIcon(node.tone === 'danger' ? 'warning' : 'info')
      return (
        <div
          className={`flex items-start gap-2.5 p-3 rounded-md border text-sm ${CALLOUT_CLASSES[node.tone ?? 'info']}`}
        >
          <Icon className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="space-y-1">
            {node.title && <div className="font-medium text-text-primary">{localize(node.title)}</div>}
            <div className="text-text-secondary whitespace-pre-line">{interpolate(localize(node.text), values)}</div>
          </div>
        </div>
      )
    }

    case 'icon': {
      const Icon = pluginIcon(node.icon)
      const sizeClass = /\bw-/.test(node.className ?? '') ? '' : 'w-4 h-4 '
      return <Icon className={`${sizeClass}${node.className ?? ''}`} />
    }

    case 'input': {
      if (node.inputType === 'checkbox') {
        return <DeclarativeCheckbox node={node} values={values} context={context} />
      }

      if (node.inputType === 'textarea') {
        return <DeclarativeTextField node={node} isTextarea values={values} context={context} />
      }

      return <DeclarativeTextField node={node} values={values} context={context} />
    }

    case 'select': {
      return <DeclarativeSelect node={node} values={values} context={context} />
    }

    case 'toggle': {
      const raw = node.id ? values[node.id] : undefined
      const isEnabled =
        raw !== undefined ? raw === true || raw === 'true' : (node.enabled ?? Boolean(node.defaultChecked))
      const labelText = node.label ? localize(node.label) : undefined

      return (
        <Toggle
          enabled={isEnabled}
          disabled={node.disabled}
          label={labelText}
          onClick={() => {
            if (node.disabled) return
            const next = !isEnabled
            const action = node.onActivate ?? node.onChange
            if (action) {
              void activatePluginAction(context.pluginId, action, {
                ...context,
                fieldId: node.id,
                value: next ? 'true' : 'false',
              })
            }
          }}
        />
      )
    }

    case 'iframe': {
      const height = typeof node.height === 'number' ? `${node.height}px` : (node.height ?? '200px')
      const width = typeof node.width === 'number' ? `${node.width}px` : (node.width ?? '100%')
      return (
        <iframe
          src={node.url}
          style={{ height, width }}
          sandbox="allow-scripts allow-forms allow-same-origin"
          className="border-0 rounded"
        />
      )
    }

    case 'image': {
      return <DeclarativeImage node={node} context={context} />
    }

    case 'log': {
      const lines = node.text.split('\n')
      const first = node.firstLine ?? 1
      const height = node.maxHeight ?? '60vh'
      return (
        <div
          className={`font-mono text-xs bg-bg-primary text-text-secondary rounded border border-border overflow-auto select-text w-full ${
            node.className ?? ''
          }`}
          style={{ maxHeight: height }}
        >
          <table className="border-separate border-spacing-0 w-full">
            <tbody>
              {lines.map((line, index) => (
                <tr key={index} className="align-top">
                  <td className="sticky left-0 bg-bg-primary pr-3 pl-3 text-right text-text-muted select-none tabular-nums border-r border-border">
                    {first + index}
                  </td>
                  <td className="pl-3 pr-3 whitespace-pre-wrap break-all">{ansiToReact(line)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }

    case 'diff': {
      let number = node.lines[0]?.line ?? 1
      return (
        <div className={`rounded border border-border overflow-hidden select-text w-full ${node.className ?? ''}`}>
          {node.title && (
            <div className="px-2 py-1 text-xs font-semibold text-text-secondary bg-bg-tertiary border-b border-border">
              {localize(node.title)}
            </div>
          )}
          <div className="font-mono text-xs overflow-x-auto">
            <table className="border-separate border-spacing-0 w-full">
              <tbody>
                {node.lines.map((line, index) => {
                  const lineNo = line.line ?? (line.type === 'added' ? undefined : number++)
                  const rowBg =
                    line.type === 'added' ? 'diff-added-bg' : line.type === 'removed' ? 'diff-removed-bg' : ''
                  const marker = line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '
                  const textColor =
                    line.type === 'added'
                      ? 'text-accent-success'
                      : line.type === 'removed'
                        ? 'text-accent-error'
                        : 'text-text-secondary'
                  return (
                    <tr key={index} className={`align-top ${rowBg}`}>
                      <td className="pl-2 pr-2 text-right text-text-muted select-none tabular-nums w-10">
                        {lineNo ?? ''}
                      </td>
                      <td className={`pl-1 pr-3 whitespace-pre-wrap break-words ${textColor}`}>
                        <span className="select-none opacity-70">{marker} </span>
                        {line.content}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )
    }

    case 'pluginZone': {
      return (
        <PluginZone
          id={node.zone}
          context={mergeZoneContext(context, node.context)}
          {...(node.className ? { className: node.className } : {})}
        />
      )
    }

    default:
      return null
  }
}
