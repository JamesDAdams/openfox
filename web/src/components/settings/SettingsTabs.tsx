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
  orientation?: 'horizontal' | 'vertical'
  className?: string
}

export function SettingsTabs<T extends string>({
  tabs,
  active,
  onChange,
  orientation = 'horizontal',
  className,
}: SettingsTabsProps<T>) {
  if (orientation === 'vertical') {
    return (
      <nav
        role="tablist"
        aria-orientation="vertical"
        className={className ?? 'w-36 sm:w-48 shrink-0 border-r border-border py-2 overflow-y-auto'}
      >
        {tabs.map((tab) => {
          const isActive = active === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-sm text-left transition-colors ${
                isActive
                  ? 'bg-bg-tertiary text-text-primary font-medium'
                  : 'text-text-muted hover:text-text-primary hover:bg-bg-tertiary'
              }`}
            >
              <span className="truncate">{tab.label}</span>
              {tab.showDot && <span className="w-1.5 h-1.5 rounded-full bg-accent-primary shrink-0" />}
            </button>
          )
        })}
      </nav>
    )
  }

  return (
    <ScrollArea
      horizontal
      options={{ scrollbars: { visibility: 'hidden' } }}
      className={className ?? 'flex border-b border-border mb-4 flex-shrink-0 px-4 pt-4'}
    >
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
