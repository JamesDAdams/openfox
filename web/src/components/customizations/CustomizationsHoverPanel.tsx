import { useSessionStore } from '../../stores/session'
import { useCustomizationsCounts, type CustomizationsPage } from './useCustomizationsCounts'
import { useLegacySkillCount } from './useCustomizationsAttention'
import { BookIcon, LightbulbIcon, PlugIcon, ServerIcon, ZapIcon } from '../shared/icons'
import { PlusIcon } from '../shared/icons'
import { Toggle } from '../shared/Toggle'
import { McpServerIcon } from '../shared/McpServerIcon'
import { formatTokens } from '../../lib/mcp-utils'
import { useSessionScope } from '../../stores/session/session-scope'
import { useSessionMcpOverrides } from './useSessionMcpOverrides'
import { useProjectMcpOverrides } from './useProjectMcpOverrides'
import { useT } from '../../hooks/useT'

const HOVER_ROWS: Array<{
  page: CustomizationsPage
  icon: (className: string) => React.ReactNode
  label: [string, string]
}> = [
  { page: 'plugins', icon: (c) => <PlugIcon className={c} />, label: ['Plugins', 'Plugins'] },
  { page: 'mcpSession', icon: (c) => <ServerIcon className={c} />, label: ['MCP Servers', 'Serveurs MCP'] },
  { page: 'skills', icon: (c) => <LightbulbIcon className={c} />, label: ['Skills', 'Compétences'] },
  { page: 'instructions', icon: (c) => <BookIcon className={c} />, label: ['Instructions', 'Instructions'] },
  { page: 'hooks', icon: (c) => <ZapIcon className={c} />, label: ['Hooks', 'Hooks'] },
]

function McpServerToggles({ workdir }: { workdir?: string }) {
  const t = useT()
  const sessionId = useSessionScope()
  const { servers, isServerDisabled, setServerDisabled } = useSessionMcpOverrides(sessionId ?? undefined, workdir)
  const { isToolDisabled } = useProjectMcpOverrides(workdir)
  if (servers.length === 0) return null

  return (
    <div className="pb-1">
      {servers.map((server) => {
        const enabled = !isServerDisabled(server)
        const activeTools = server.tools.filter((tool) => !isToolDisabled(server.name, tool.name))
        const activeTokens = activeTools.reduce((sum, tool) => sum + tool.estimatedTokens, 0)
        return (
          <div
            key={server.name}
            data-testid={`customizations-hover-mcp-${server.name}`}
            className="flex items-center gap-2 pl-9 pr-3 py-1"
          >
            <McpServerIcon icon={server.config.icon} size={14} />
            <div className="flex-1 min-w-0">
              <div className="truncate text-xs text-text-muted">{server.name}</div>
              {enabled ? (
                <div className="truncate text-[10px] text-text-muted/70">
                  {t(
                    {
                      en: { one: '{{count}} tool · {{tokens}}', other: '{{count}} tools · {{tokens}}' },
                      fr: { one: '{{count}} outil · {{tokens}}', other: '{{count}} outils · {{tokens}}' },
                    },
                    { count: activeTools.length, tokens: formatTokens(activeTokens) },
                  )}
                </div>
              ) : null}
            </div>
            <Toggle
              enabled={enabled}
              disabled={!sessionId}
              label={t(
                { en: 'Enable {{name}} in this conversation', fr: 'Activer {{name}} dans cette conversation' },
                { name: server.name },
              )}
              onClick={() => void setServerDisabled(server, enabled)}
            />
          </div>
        )
      })}
    </div>
  )
}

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
    <div className="absolute bottom-full right-0 z-50 pb-1">
      <div
        data-testid="customizations-hover"
        className="w-72 max-w-[90vw] rounded-lg border border-border bg-bg-secondary shadow-lg overflow-hidden"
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
            <div key={row.page}>
              <button
                type="button"
                data-testid={`customizations-hover-row-${row.page}`}
                onClick={() => onNavigate(row.page)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-text-primary hover:bg-bg-tertiary transition-colors text-left"
              >
                {row.icon('w-4 h-4 shrink-0 text-text-muted')}
                <span className="flex-1 min-w-0 truncate">{t({ en: row.label[0], fr: row.label[1] })}</span>
                <span className="text-xs text-text-muted">{counts[row.page] ?? 0}</span>
              </button>
              {row.page === 'mcpSession' ? <McpServerToggles workdir={workdir} /> : null}
            </div>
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
    </div>
  )
}
