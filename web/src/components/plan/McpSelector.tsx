import { useState } from 'react'
import { useT } from '../../hooks/useT'
import { useSessionStore } from '../../stores/session'
import { ExtensionsIcon } from '../shared/icons'
import { CustomizationsModal, type CustomizationsPage } from '../customizations/CustomizationsModal'
import { CustomizationsHoverPanel } from '../customizations/CustomizationsHoverPanel'
import { useLegacySkillCount } from '../customizations/useCustomizationsAttention'

/**
 * VS Code-style Customizations button: an icon-only trigger with a hover panel
 * listing per-section counts; clicking opens the customizations modal.
 */
export function McpSelector({ initialPage = 'mcp' }: { initialPage?: CustomizationsPage } = {}) {
  const t = useT()
  const workdir = useSessionStore((s) => s.currentSession?.workdir)
  const [isOpen, setIsOpen] = useState(false)
  const [modalPage, setModalPage] = useState<CustomizationsPage | null>(null)
  const legacySkills = useLegacySkillCount(workdir, true)

  return (
    <div
      className="relative"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOpen(false)
      }}
    >
      <button
        type="button"
        onClick={() => {
          setIsOpen(false)
          setModalPage(initialPage)
        }}
        onFocus={() => setIsOpen(true)}
        aria-haspopup="dialog"
        aria-label={t({ en: 'Customizations', fr: 'Personnalisations' })}
        title={t({ en: 'Customizations', fr: 'Personnalisations' })}
        data-testid="customizations-trigger"
        className="relative flex items-center gap-1 px-1.5 py-0.5 rounded text-text-muted hover:text-text-primary hover:bg-bg-tertiary transition-colors"
      >
        <ExtensionsIcon className="w-4 h-4" />
        {legacySkills > 0 ? (
          <span
            data-testid="customizations-trigger-badge"
            className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-accent-warning"
          />
        ) : null}
      </button>

      {isOpen ? (
        <CustomizationsHoverPanel
          workdir={workdir}
          onNavigate={(page) => {
            setIsOpen(false)
            setModalPage(page)
          }}
        />
      ) : null}

      <CustomizationsModal
        isOpen={modalPage !== null}
        onClose={() => setModalPage(null)}
        initialPage={modalPage ?? initialPage}
        workdir={workdir}
      />
    </div>
  )
}
