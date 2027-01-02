import { useState } from 'react'
import { useSessionStore } from '../../stores/session'
import { useT } from '../../hooks/useT'
import { useLocalizedString } from '../../hooks/useLocalizedString'
import { usePlugins } from '../../hooks/usePlugins'
import { useSessionScope, useScopedPaneState } from '../../stores/session/session-scope'
import { useSetting } from '../../hooks/useSetting'
import { SETTINGS_KEYS } from '../../lib/resources'
import { DropdownMenu, type DropdownMenuItem } from '../shared/DropdownMenu'
import { CustomizationsModal } from '../customizations/CustomizationsModal'
import { ChevronDownIcon } from '../shared/icons'

export function DangerLevelSelector() {
  const t = useT()
  const loc = useLocalizedString()
  const { contributions } = usePlugins()
  const pluginDangerLevels = contributions.dangerLevels ?? []
  const [settingsOpen, setSettingsOpen] = useState(false)
  const sessionId = useSessionScope()
  const workdir = useScopedPaneState(
    sessionId,
    (pane) => pane.session?.workdir ?? '',
    (state) => state.currentSession?.workdir ?? '',
    '',
  )
  const dangerLevel = useScopedPaneState(
    sessionId,
    (pane) => pane.session?.dangerLevel ?? 'normal',
    (state) => state.currentSession?.dangerLevel ?? 'normal',
    'normal',
  )
  const switchDangerLevel = useSessionStore((state) => state.switchDangerLevel)

  const displayModeSetting = useSetting(SETTINGS_KEYS.DISPLAY_DANGER_LEVEL_DISPLAY_MODE, 'default')
  const autoListSetting = useSetting(SETTINGS_KEYS.DISPLAY_DANGER_LEVEL_AUTO_LIST, 'false')
  const autoListThresholdSetting = useSetting(SETTINGS_KEYS.DISPLAY_DANGER_LEVEL_AUTO_LIST_THRESHOLD, '3')

  if (!sessionId) return null

  const totalDangerLevels = 2 + pluginDangerLevels.length
  const threshold = parseInt(autoListThresholdSetting.value || '3', 10) || 3
  const isAutoList = autoListSetting.value === 'true' && totalDangerLevels > threshold
  const isListMode = displayModeSetting.value === 'list' || isAutoList

  if (isListMode) {
    const isDangerous = dangerLevel === 'dangerous'
    const isWhitelist = dangerLevel === 'whitelist' || dangerLevel === 'whitelist_only'
    const currentLabel =
      dangerLevel === 'normal'
        ? t({ en: 'Normal', fr: 'Normal' })
        : dangerLevel === 'dangerous'
          ? t({ en: 'Dangerous', fr: 'Dangereux' })
          : (() => {
              const found = pluginDangerLevels.find((dl) => dl.id === dangerLevel)
              return found ? loc(found.label) : dangerLevel
            })()

    const items: DropdownMenuItem[] = [
      {
        label: t({ en: 'Normal', fr: 'Normal' }),
        onClick: () => switchDangerLevel(sessionId, 'normal'),
        className: dangerLevel === 'normal' ? 'text-accent-success font-medium' : undefined,
      },
      ...pluginDangerLevels.map((dl) => ({
        label: loc(dl.label),
        onClick: () => switchDangerLevel(sessionId, dl.id),
        className: dangerLevel === dl.id ? 'text-accent-primary font-medium' : undefined,
      })),
      {
        label: t({ en: 'Dangerous', fr: 'Dangereux' }),
        onClick: () => switchDangerLevel(sessionId, 'dangerous'),
        danger: true,
        className: dangerLevel === 'dangerous' ? 'font-medium' : undefined,
      },
    ]

    return (
      <>
        <div className="flex items-center gap-1">
          <DropdownMenu
            items={items}
            align="left"
            minWidth="160px"
            trigger={
              <button
                type="button"
                className={`flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded transition-colors ${
                  isDangerous
                    ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                    : 'bg-bg-tertiary/50 text-text-primary hover:bg-bg-tertiary'
                }`}
                data-testid="danger-level-dropdown"
              >
                <span>{currentLabel}</span>
                <ChevronDownIcon className="w-3 h-3 opacity-70" />
              </button>
            }
          />
          {isWhitelist && (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-1 rounded hover:bg-bg-tertiary text-text-muted hover:text-text-primary transition-colors"
              title={t({ en: 'Configure Default Danger Level', fr: 'Configurer le niveau de danger par défaut' })}
              aria-label={t({ en: 'Configure Default Danger Level', fr: 'Configurer le niveau de danger par défaut' })}
              data-testid="danger-level-edit"
            >
              <svg
                className="w-3 h-3"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                <path d="m15 5 4 4" />
              </svg>
            </button>
          )}
        </div>
        {settingsOpen && (
          <CustomizationsModal
            isOpen={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            workdir={workdir}
            initialPage="dangerLevel"
          />
        )}
      </>
    )
  }

  return (
    <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-bg-tertiary/50">
      <button
        type="button"
        onClick={() => switchDangerLevel(sessionId, 'normal')}
        className={`px-2 py-0.5 text-xs font-medium rounded transition-colors ${
          dangerLevel === 'normal'
            ? 'bg-accent-success/20 text-accent-success'
            : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
        }`}
        title={t({
          en: 'Normal mode - requires path confirmation',
          fr: 'Mode normal - confirmation des chemins requise',
        })}
      >
        {t({ en: 'Normal', fr: 'Normal' })}
      </button>
      {pluginDangerLevels.map((dl) => (
        <button
          key={dl.id}
          type="button"
          onClick={() => switchDangerLevel(sessionId, dl.id)}
          className={`px-2 py-0.5 text-xs font-medium rounded transition-colors ${
            dangerLevel === dl.id
              ? 'bg-accent-primary/20 text-accent-primary'
              : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
          }`}
          title={dl.description ? loc(dl.description) : undefined}
        >
          {loc(dl.label)}
        </button>
      ))}
      <button
        type="button"
        onClick={() => switchDangerLevel(sessionId, 'dangerous')}
        className={`px-2 py-0.5 text-xs font-medium rounded transition-colors ${
          dangerLevel === 'dangerous'
            ? 'bg-red-500/20 text-red-400'
            : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
        }`}
        title={t({
          en: 'Dangerous mode - bypasses all confirmations',
          fr: 'Mode dangereux - contourne toutes les confirmations',
        })}
      >
        {t({ en: 'Dangerous', fr: 'Dangereux' })}
      </button>
    </div>
  )
}
