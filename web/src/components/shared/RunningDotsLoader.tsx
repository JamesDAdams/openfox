import { useT } from '../../hooks/useT'

interface RunningDotsLoaderProps {
  className?: string
}

/**
 * Compact 2×2 rotating dot-grid loader shown on the right of running
 * conversations (matches Google Antigravity's activity indicator).
 */
export function RunningDotsLoader({ className }: RunningDotsLoaderProps) {
  const t = useT()
  const label = t({ en: 'AI is working', fr: 'L’IA travaille' })

  return (
    <span
      role="status"
      aria-label={label}
      title={label}
      data-testid="running-dots-loader"
      className={`running-dots-grid shrink-0 text-text-secondary ${className ?? ''}`}
    >
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
    </span>
  )
}
