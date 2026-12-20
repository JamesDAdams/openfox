import { ScrollArea } from '../shared/ScrollArea'

export interface SettingsTabItem<T extends string> {
  id: T
  label: string
  showDot?: boolean
}

interface SettingsTabsProps<T extends string> {
  tabs: SettingsTabItem<T>[]
  active: T
  onChange: (id: T) => void
  className?: string
}

export function SettingsTabs<T extends string>({
  tabs,
  active,
  onChange,
  className = 'flex border-b border-border mb-4 flex-shrink-0 px-4 pt-4',
}: SettingsTabsProps<T>) {
  return (
    <ScrollArea horizontal options={{ scrollbars: { visibility: 'hidden' } }} className={className}>
      <div role="tablist" className="flex">
        {tabs.map((tab) => {
          const isActive = active === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              className={`relative px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                isActive
                  ? 'border-accent-primary text-accent-primary'
                  : 'border-transparent text-text-muted hover:text-text-secondary hover:border-border'
              }`}
            >
              {tab.label}
              {tab.showDot && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-accent-primary" />}
            </button>
          )
        })}
      </div>
    </ScrollArea>
  )
}
