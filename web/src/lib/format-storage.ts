const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

/** Human-readable size for storage totals, which routinely exceed a gigabyte. */
export function formatStorageSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < UNITS.length - 1) {
    value /= 1024
    unitIndex++
  }
  const unit = UNITS[unitIndex] ?? 'B'
  if (unitIndex === 0) return `${Math.round(value)} B`
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${unit}`
}
