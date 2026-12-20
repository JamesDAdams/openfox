import type { ReactNode } from 'react'
import { Tooltip } from '../../shared/Tooltip'
import { InfoIcon } from '../../shared/icons'
import { useT } from '../../../hooks/useT'

const labelClass = 'block text-[11px] text-text-secondary mb-0.5'

export function PropertyLabel({ label, hint, suffix }: { label: string; hint: string; suffix?: ReactNode }) {
  return (
    <label className={`${labelClass} flex items-center gap-1`}>
      <span>
        {label}
        {suffix}
      </span>
      <PropertyHintIcon hint={hint} label={label} />
    </label>
  )
}

export function PropertyHintIcon({ hint, label, className = '' }: { hint: string; label: string; className?: string }) {
  const t = useT()
  return (
    <Tooltip content={hint} delay={0} triggerClassName={`inline-flex items-center shrink-0 ${className}`.trim()}>
      <button
        type="button"
        aria-label={t({ en: `About ${label}`, fr: `À propos de ${label}` })}
        className="inline-flex items-center justify-center text-text-muted hover:text-accent-primary focus:outline-none focus:text-accent-primary transition-colors"
      >
        <InfoIcon className="w-3 h-3" />
      </button>
    </Tooltip>
  )
}
