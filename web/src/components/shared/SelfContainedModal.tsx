import { ScrollArea } from './ScrollArea'
import { useState, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CloseButton } from './IconButton'
import { useT } from '../../hooks/useT'
import { ModalDepthContext, enterModalLayer } from '../../lib/modalStack'

interface ModalProps {
  label?: ReactNode
  title?: ReactNode
  headerRight?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | 'full'
  minHeight?: string
  children: ReactNode
  footer?: ReactNode
  className?: string
  onClose?: () => void
  isOpen?: boolean
  closeOnBackdropClick?: boolean
  closeOnEscape?: boolean
  showCloseButton?: boolean
  scrollable?: boolean
}

const sizeClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-6xl',
  '3xl': 'max-w-7xl',
  full: 'max-w-[95vw] h-[90vh] flex-1',
}

export function Modal({
  label,
  title,
  headerRight,
  size = 'md',
  minHeight,
  children,
  footer,
  className,
  onClose,
  isOpen: controlledIsOpen,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  showCloseButton = true,
  scrollable = true,
}: ModalProps) {
  const t = useT()
  const [internalIsOpen, setInternalIsOpen] = useState(false)
  const isControlled = controlledIsOpen !== undefined
  const isOpen = isControlled ? controlledIsOpen : internalIsOpen

  const open = useCallback(() => {
    if (!isControlled) setInternalIsOpen(true)
  }, [isControlled])

  const close = useCallback(() => {
    if (!isControlled) setInternalIsOpen(false)
    onClose?.()
  }, [isControlled, onClose])

  const closeRef = useRef(close)
  closeRef.current = close
  const depth = useContext(ModalDepthContext) + 1

  useEffect(() => {
    if (!isOpen || !closeOnEscape) return
    const layer = enterModalLayer(depth)
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (!layer.isTopmost()) return
      const active = document.activeElement
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return
      e.stopPropagation()
      closeRef.current()
    }
    document.addEventListener('keydown', handler)
    return () => {
      document.removeEventListener('keydown', handler)
      layer.exit()
    }
  }, [isOpen, closeOnEscape, depth])

  const trigger =
    label &&
    (typeof label === 'string' ? (
      <button type="button" onClick={open} className={className}>
        {label}
      </button>
    ) : (
      <span onClick={open} className={className} style={{ cursor: 'pointer' }}>
        {label}
      </span>
    ))

  return (
    <>
      {trigger}
      {isOpen &&
        (typeof document !== 'undefined'
          ? createPortal(
              <ModalDepthContext.Provider value={depth}>
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                  <div
                    className="absolute inset-0 bg-black/60 backdrop-blur-sm"
                    onClick={closeOnBackdropClick ? close : undefined}
                  />
                  <div
                    role="dialog"
                    className={`relative w-full ${sizeClasses[size]} max-h-[90vh] bg-bg-secondary border border-border rounded shadow-xl flex flex-col`}
                  >
                    {(title || headerRight || showCloseButton) && (
                      <div className="flex items-start gap-3 px-4 py-3 border-b border-border">
                        <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-2">
                          {title && <h2 className="text-lg font-semibold text-text-primary">{title}</h2>}
                          {headerRight && <div className="flex items-center gap-2 min-w-0">{headerRight}</div>}
                        </div>
                        {showCloseButton && (
                          <CloseButton
                            onClick={close}
                            aria-label={t({ en: 'Close', fr: 'Fermer' })}
                            className="shrink-0"
                            iconSize="w-5 h-5"
                          />
                        )}
                      </div>
                    )}
                    {scrollable ? (
                      <ScrollArea className="p-4 flex-1 min-h-0" style={minHeight ? { minHeight } : undefined}>
                        {children}
                      </ScrollArea>
                    ) : (
                      <div
                        className="p-4 flex-1 min-h-0 overflow-hidden flex flex-col"
                        style={minHeight ? { minHeight } : undefined}
                      >
                        {children}
                      </div>
                    )}
                    {footer && <div className="px-4 py-3 border-t border-border">{footer}</div>}
                  </div>
                </div>
              </ModalDepthContext.Provider>,
              document.body,
            )
          : null)}
    </>
  )
}
