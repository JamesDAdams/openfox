import { useSessionStore } from '../../stores/session'
import { useCustomizationsCounts, type CustomizationsPage } from './useCustomizationsCounts'
import { useLegacySkillCount } from './useCustomizationsAttention'
import { BookIcon, LightbulbIcon, PlugIcon, ServerIcon, ZapIcon } from '../shared/icons'
import { PlusIcon } from '../shared/icons'
import { useT } from '../../hooks/useT'

const HOVER_ROWS: Array<{
  page: CustomizationsPage
  icon: (className: string) => React.ReactNode
  label: [string, string]
}> = [
  { page: 'plugins', icon: (c) => <PlugIcon className={c} />, label: ['Plugins', 'Plugins'] },
  { page: 'mcp', icon: (c) => <ServerIcon className={c} />, label: ['MCP Servers', 'Serveurs MCP'] },
  { page: 'skills', icon: (c) => <LightbulbIcon className={c} />, label: ['Skills', 'Compétences'] },
  { page: 'instructions', icon: (c) => <BookIcon className={c} />, label: ['Instructions', 'Instructions'] },
  { page: 'hooks', icon: (c) => <ZapIcon className={c} />, label: ['Hooks', 'Hooks'] },
]

export function CustomizationsHoverPanel({
  workdir,
  onNavigate,
}: {
  workdir?: string
  onNavigate: (page: CustomizationsPage) => void
}) {
  const t = useT()
  const counts = useCustomizationsCounts(workdir, true)
  const legacySkills = useLegacySkillCount(workdir, true)
  const mode = useSessionStore((state) => state.currentSession?.mode)
  const project = workdir?.split('/').filter(Boolean).pop()

  return (
    <div
      data-testid="customizations-hover"
      className="absolute bottom-full mb-1 right-0 z-50 w-72 max-w-[90vw] rounded-lg border border-border bg-bg-secondary shadow-lg overflow-hidden"
    >
      <div className="px-3 pt-2.5 pb-2">
        <div className="text-sm font-semibold text-text-primary">
          {t({ en: 'Session Customizations', fr: 'Personnalisations de la session' })}
        </div>
        <div className="text-xs text-text-muted truncate">
          {[mode ?? 'OpenFox', project].filter(Boolean).join(' · ')}
        </div>
      </div>
      <div className="flex flex-col">
        {HOVER_ROWS.map((row) => (
          <button
            key={row.page}
            type="button"
            data-testid={`customizations-hover-row-${row.page}`}
            onClick={() => onNavigate(row.page)}
            className="flex items-center gap-2 px-3 py-1.5 text-sm text-text-primary hover:bg-bg-tertiary transition-colors text-left"
          >
            {row.icon('w-4 h-4 shrink-0 text-text-muted')}
            <span className="flex-1 min-w-0 truncate">{t({ en: row.label[0], fr: row.label[1] })}</span>
            <span className="text-xs text-text-muted">{counts[row.page] ?? 0}</span>
          </button>
        ))}
      </div>
      {legacySkills > 0 ? (
        <div className="px-3 py-2 border-t border-border">
          <div className="text-xs font-semibold text-text-primary mb-1">
            {t({ en: 'Needs attention', fr: 'Attention requise' })}
          </div>
          <button
            type="button"
            data-testid="customizations-hover-migrations"
            onClick={() => onNavigate('skills')}
            className="block text-xs text-accent-primary hover:underline text-left"
          >
            {t(
              { en: '{{count}} customization(s) need migration', fr: '{{count}} personnalisation(s) à migrer' },
              { count: legacySkills },
            )}
          </button>
        </div>
      ) : null}
      <div className="border-t border-border px-3 py-2">
        <button
          type="button"
          data-testid="customizations-hover-browse"
          onClick={() => onNavigate('browse')}
          className="flex items-center gap-1.5 text-sm text-accent-primary hover:underline"
        >
          <PlusIcon className="w-3 h-3" />
          {t({ en: 'Browse Additional', fr: 'Parcourir davantage' })}
        </button>
      </div>
    </div>
  )
}
