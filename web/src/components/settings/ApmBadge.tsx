import { useT } from '../../hooks/useT'

/** Marks skills, agents and MCP servers installed by the APM CLI. */
export function ApmBadge() {
  const t = useT()
  return (
    <span
      className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-accent-primary/10 text-accent-primary"
      title={t({ en: 'Installed with APM', fr: 'Installé avec APM' })}
    >
      {t({ en: 'APM', fr: 'APM' })}
    </span>
  )
}
