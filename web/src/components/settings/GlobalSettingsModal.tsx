import { ScrollArea } from '../shared/ScrollArea'
import { useEffect, useState } from 'react'
import { Modal } from '../shared/SelfContainedModal'
import { SettingsTabs } from './SettingsTabs'
import { useT } from '../../hooks/useT'
import { NotificationSettings } from './NotificationSettings'
import { SkillsContent } from './SkillsModal'
import { InstructionsTab } from './tabs/InstructionsTab'
import { DisplayTab } from './tabs/DisplayTab'
import { AdvancedTab } from './tabs/AdvancedTab'
import { UpdatesTab } from './tabs/UpdatesTab'
import { BackupsTab } from './tabs/BackupsTab'
import { KeybindingsTab } from './tabs/KeybindingsTab'
import { ToolsTab } from './tabs/ToolsTab'
import { McpServersTab } from './tabs/McpServersTab'
import { BrowserTab } from './tabs/BrowserTab'
import { SpeechToTextTab } from './tabs/SpeechToTextTab'
import { PluginsTab } from './tabs/PluginsTab'
import { ApmSection } from './ApmSection'
import { useUpdateStore } from '../../stores/update'
import { wsClient } from '../../lib/ws'
import { PluginZone } from '../plugins/PluginZone'
import { PluginSettingsTabContent } from './PluginSettingsTabContent'
import { usePlugins } from '../../hooks/usePlugins'
import { useLocalizedString } from '../../hooks/useLocalizedString'

export type CoreTab =
  | 'instructions'
  | 'skills'
  | 'plugins'
  | 'apm'
  | 'notifications'
  | 'display'
  | 'keybindings'
  | 'updates'
  | 'backups'
  | 'advanced'
  | 'tools'
  | 'mcp'
  | 'browser'
  | 'speech'

export type Tab = CoreTab | `plugin:${string}:${string}`

export const OPEN_SETTINGS_EVENT = 'open-global-settings'

export function openSettings(tab?: Tab) {
  window.dispatchEvent(new CustomEvent(OPEN_SETTINGS_EVENT, { detail: { tab } }))
}

interface GlobalSettingsModalProps {
  isOpen: boolean
  onClose: () => void
  /** Tab to show when the modal opens. Defaults to 'instructions'. */
  initialTab?: Tab
}

export function GlobalSettingsModal({ isOpen, onClose, initialTab }: GlobalSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<Tab>('instructions')
  const updateAvailable = useUpdateStore((state) => state.status === 'available')
  const { contributions } = usePlugins()
  const localize = useLocalizedString()
  const t = useT()

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab ?? 'instructions')
    }
  }, [isOpen, initialTab])

  const pluginTabs = [...(contributions.settingsTabs ?? [])]
    .filter((tab) => (tab.scope ?? 'global') === 'global')
    .sort((a, b) => (a.order ?? 50) - (b.order ?? 50))
  const activePluginTab = pluginTabs.find((tab) => `plugin:${tab.pluginId}:${tab.id}` === activeTab)

  const tabs: { id: Tab; label: string; showDot?: boolean }[] = [
    { id: 'instructions', label: t({ en: 'Instructions', fr: 'Instructions' }) },
    { id: 'tools', label: t({ en: 'Tools', fr: 'Outils' }) },
    { id: 'mcp', label: t({ en: 'MCP Servers', fr: 'Serveurs MCP' }) },
    { id: 'browser', label: t({ en: 'Browser', fr: 'Navigateur' }) },
    { id: 'speech', label: t({ en: 'Speech to Text', fr: 'Dictée vocale' }) },
    { id: 'skills', label: t({ en: 'Skills', fr: 'Compétences' }) },
    { id: 'plugins', label: t({ en: 'Plugins', fr: 'Plugins' }) },
    { id: 'apm', label: t({ en: 'APM', fr: 'APM' }) },
    { id: 'notifications', label: t({ en: 'Notifications', fr: 'Notifications' }) },
    { id: 'display', label: t({ en: 'Display', fr: 'Affichage' }) },
    { id: 'keybindings', label: t({ en: 'Keybindings', fr: 'Raccourcis clavier' }) },
    { id: 'updates', label: t({ en: 'Updates', fr: 'Mises à jour' }), showDot: updateAvailable },
    { id: 'backups', label: t({ en: 'Backups', fr: 'Sauvegardes' }) },
    { id: 'advanced', label: t({ en: 'Advanced', fr: 'Avancé' }) },
    ...pluginTabs.map((tab) => ({
      id: `plugin:${tab.pluginId}:${tab.id}` as Tab,
      label: localize(tab.label),
    })),
  ]

  const handleClose = () => {
    try {
      wsClient.send('context.checkDynamic', {})
    } catch {
      // WS might not be connected
    }
    onClose()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t({ en: 'Settings', fr: 'Paramètres' })}
      size="xl"
      scrollable={false}
    >
      <div data-global-settings className="flex h-full min-h-0 -m-4">
        {/* Vertical tab sidebar — matches Customizations so every tab stays visible */}
        <SettingsTabs tabs={tabs} active={activeTab} onChange={setActiveTab} orientation="vertical" />

        {/* Tab content - scrolls independently, scrollbar at modal edge */}
        <ScrollArea className="flex-1 min-w-0 min-h-0 p-4">
          <PluginZone id="settings.content" context={{ tab: activeTab }}>
            {activeTab === 'instructions' && <InstructionsTab />}
            {activeTab === 'skills' && <SkillsContent isOpen={isOpen} />}
            {activeTab === 'plugins' && <PluginsTab />}
            {activeTab === 'apm' && <ApmSection scope="global" />}
            {activeTab === 'notifications' && <NotificationSettings />}
            {activeTab === 'display' && <DisplayTab />}
            {activeTab === 'keybindings' && <KeybindingsTab />}
            {activeTab === 'tools' && <ToolsTab />}
            {activeTab === 'mcp' && <McpServersTab />}
            {activeTab === 'browser' && <BrowserTab />}
            {activeTab === 'speech' && <SpeechToTextTab />}
            {activeTab === 'updates' && <UpdatesTab />}
            {activeTab === 'backups' && <BackupsTab />}
            {activeTab === 'advanced' && <AdvancedTab onClose={onClose} />}
            {activePluginTab && <PluginSettingsTabContent tab={activePluginTab} />}
          </PluginZone>
        </ScrollArea>
      </div>
    </Modal>
  )
}
