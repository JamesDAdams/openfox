export async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text)
    return
  }
  const textArea = document.createElement('textarea')
  textArea.value = text
  textArea.style.position = 'fixed'
  textArea.style.left = '-999999px'
  document.body.appendChild(textArea)
  textArea.select()
  document.execCommand('copy')
  document.body.removeChild(textArea)
}

/**
 * Re-encode an image source as a PNG blob. The async clipboard only accepts
 * image/png in most browsers, so JPEG/WebP/GIF screenshots must be converted
 * before they can be written.
 */
async function imageToPngBlob(src: string): Promise<Blob | null> {
  const res = await fetch(src)
  const blob = await res.blob()
  if (blob.type === 'image/png') return blob

  const image = await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
  if (!image || typeof document === 'undefined') return null

  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth || image.width
  canvas.height = image.naturalHeight || image.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(image, 0, 0)
  return new Promise((resolve) => canvas.toBlob((result) => resolve(result), 'image/png'))
}

/**
 * Copy an image (data URL or http URL) to the system clipboard as image/png.
 * Returns false when the browser cannot write images, so callers can fall back
 * to copying text.
 */
export async function copyImageToClipboard(src: string): Promise<boolean> {
  if (!src || typeof navigator === 'undefined') return false
  const clipboard = navigator.clipboard
  const ClipboardItemCtor = typeof ClipboardItem !== 'undefined' ? ClipboardItem : undefined
  if (!clipboard?.write || !ClipboardItemCtor) return false

  try {
    const blob = await imageToPngBlob(src)
    if (!blob) return false
    await clipboard.write([new ClipboardItemCtor({ 'image/png': blob })])
    return true
  } catch {
    return false
  }
}
