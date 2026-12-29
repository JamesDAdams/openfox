import { useState, useCallback } from 'react'
import { ContextMenu, type ContextMenuItem } from '../components/shared/ContextMenu'

export function useContextMenu() {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const [imageSrc, setImageSrc] = useState<string | null>(null)

  const onContextMenu = useCallback((e: React.MouseEvent, enabled: boolean) => {
    if (!enabled) return
    if (window.getSelection()?.toString()) return
    const target = e.target instanceof Element ? e.target : null
    if (target?.closest('a')) return
    e.preventDefault()
    // Remember the image under the cursor so "Copy" can copy the picture
    // itself instead of the (empty) message text.
    const img = target?.closest('img') as HTMLImageElement | null
    setImageSrc(img?.currentSrc || img?.src || null)
    setPos({ x: e.clientX, y: e.clientY })
  }, [])

  const contextMenu = (items: ContextMenuItem[]) => (
    <ContextMenu
      position={pos}
      onClose={() => {
        setPos(null)
        setImageSrc(null)
      }}
      items={items}
    />
  )

  return { onContextMenu, contextMenu, imageSrc }
}
