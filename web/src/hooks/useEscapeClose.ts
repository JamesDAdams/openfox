import { useContext, useEffect, useRef } from 'react'
import { ModalDepthContext, enterModalLayer } from '../lib/modalStack'

/**
 * Close a modal on Escape, without the keypress leaking to other layers.
 * Returns the React nesting depth of the layer: children rendered inside the
 * modal must be wrapped in `ModalDepthContext.Provider value={depth}` so a
 * modal opened from it (a picker, an edit dialog…) registers as a deeper layer
 * and only that one reacts to Escape.
 */
export function useEscapeClose(isOpen: boolean, onClose: () => void) {
  const depth = useContext(ModalDepthContext) + 1
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    if (!isOpen) return
    const layer = enterModalLayer(depth)
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (!layer.isTopmost()) return
      e.stopPropagation()
      onCloseRef.current()
    }
    document.addEventListener('keydown', handler)
    return () => {
      document.removeEventListener('keydown', handler)
      layer.exit()
    }
  }, [isOpen, depth])
  return depth
}
