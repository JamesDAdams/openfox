import type { ReactNode } from 'react'
import { ItemsHeader } from '../shared/ItemsHeader'
import { CRUDListScaffold } from './CRUDListScaffold'
import { useT } from '../../hooks/useT'

interface CrudListBodyProps<T> {
  /** Lists rendered inline (Customizations page) instead of inside a modal. */
  embedded: boolean
  description: string
  onNew: () => void
  loading: boolean
  loadingLabel: string
  emptyLabel: string
  defaults: T[]
  userItems: T[]
  projectItems: T[]
  renderItems: (items: T[]) => ReactNode
  renderBuiltIn?: (items: T[]) => ReactNode
  builtInLabel: string
}

/**
 * List body shared by the CRUD modals: built-in section, then the user/project
 * sections, which read `Workspace`/`User` when embedded and `Custom`/`Project`
 * inside the modal itself.
 */
export function CrudListBody<T>({
  embedded,
  description,
  onNew,
  loading,
  loadingLabel,
  emptyLabel,
  defaults,
  userItems,
  projectItems,
  renderItems,
  renderBuiltIn,
  builtInLabel,
}: CrudListBodyProps<T>) {
  const t = useT()
  const builtInSection = defaults.length > 0 && (
    <ItemsHeader label={builtInLabel}>{(renderBuiltIn ?? renderItems)(defaults)}</ItemsHeader>
  )
  const sections = embedded
    ? [
        { label: t({ en: 'Workspace', fr: 'Espace de travail' }), items: projectItems },
        { label: t({ en: 'User', fr: 'Utilisateur' }), items: userItems },
      ]
    : [
        { label: t({ en: 'Custom', fr: 'Personnalisés' }), items: userItems },
        { label: t({ en: 'Project', fr: 'Projet' }), items: projectItems },
      ]
  return (
    <CRUDListScaffold
      description={description}
      onNew={onNew}
      loading={loading}
      hasItems={defaults.length > 0 || userItems.length > 0 || projectItems.length > 0}
      loadingLabel={loadingLabel}
      emptyLabel={emptyLabel}
    >
      {!embedded && builtInSection}
      {sections.map(
        (section) =>
          section.items.length > 0 && (
            <ItemsHeader key={section.label} label={section.label}>
              {renderItems(section.items)}
            </ItemsHeader>
          ),
      )}
      {embedded && builtInSection}
    </CRUDListScaffold>
  )
}
