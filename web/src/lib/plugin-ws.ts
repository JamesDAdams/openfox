import { notificationsResource, pluginListResource } from './resources'
import { snapshot, write } from './resourceCache'
import { usePluginToastStore } from '../stores/pluginToasts'
import { usePluginUiStore } from '../stores/pluginUi'
import type { NotificationsData, PluginListData } from './plugin-actions'
import type { ServerMessage } from '@shared/protocol.js'
import type { PluginNotification, PluginUiPanelCommandPayload } from '@shared/plugin.js'

const NOTIFICATIONS_KEY = notificationsResource.keyOf()

function current(): NotificationsData {
  return snapshot<NotificationsData>(NOTIFICATIONS_KEY).data ?? { notifications: [], unreadCount: 0 }
}

export function handlePluginMessage(message: ServerMessage): boolean {
  switch (message.type) {
    case 'plugin.notification': {
      const payload = message.payload as { notification: PluginNotification; unreadCount: number }
      const previous = current()
      write(NOTIFICATIONS_KEY, {
        notifications: [
          payload.notification,
          ...previous.notifications.filter((n) => n.id !== payload.notification.id),
        ],
        unreadCount: payload.unreadCount,
      })
      usePluginToastStore.getState().push(payload.notification)
      return true
    }
    case 'plugin.notification_read': {
      const payload = message.payload as { unreadCount: number }
      write(NOTIFICATIONS_KEY, { ...current(), unreadCount: payload.unreadCount })
      return true
    }
    case 'plugin.notification_deleted': {
      const payload = message.payload as { id?: string; all?: boolean }
      const previous = current()
      if (payload.all) {
        write(NOTIFICATIONS_KEY, { notifications: [], unreadCount: 0 })
        return true
      }
      const notifications = previous.notifications.filter((notification) => notification.id !== payload.id)
      write(NOTIFICATIONS_KEY, {
        notifications,
        unreadCount: notifications.filter((notification) => !notification.readAt).length,
      })
      return true
    }
    case 'plugin.ui_state': {
      const payload = message.payload as {
        pluginId: string
        panelId?: string
        sessionId?: string
        key: string
        value: unknown
      }
      usePluginUiStore
        .getState()
        .setState(payload.pluginId, payload.panelId, payload.key, payload.value, payload.sessionId ?? message.sessionId)
      return true
    }
    case 'plugin.ui_panel': {
      const payload = message.payload as PluginUiPanelCommandPayload
      const sessionId = payload.sessionId ?? message.sessionId
      const uiStore = usePluginUiStore.getState()
      const panelList = snapshot<PluginListData>(pluginListResource.keyOf()).data?.contributions.panels ?? []
      const descriptor = panelList.find(
        (candidate) =>
          candidate.id === payload.panelId &&
          (!candidate.pluginId || candidate.pluginId === 'unknown' || candidate.pluginId === payload.pluginId),
      )
      const isSide = descriptor?.placement === 'side'

      if (payload.action === 'close') {
        if (isSide) {
          uiStore.closeSidePanel(sessionId)
        } else {
          const active = uiStore.activePanel
          if (
            !payload.panelId ||
            (active && active.pluginId === payload.pluginId && active.panelId === payload.panelId)
          ) {
            uiStore.closePanel()
          }
          // Also close side panel if plugin requested closing without specifying a modal panel id
          if (!payload.panelId) {
            const side = uiStore.getSidePanel(sessionId)
            if (side && side.pluginId === payload.pluginId) uiStore.closeSidePanel(sessionId)
          }
        }
        return true
      }

      if (payload.state && typeof payload.state === 'object') {
        for (const [key, value] of Object.entries(payload.state)) {
          uiStore.setState(payload.pluginId, payload.panelId, key, value, sessionId)
        }
      }

      const panelContext = {
        ...(sessionId ? { sessionId } : {}),
        ...(payload.context?.workdir ? { workdir: payload.context.workdir } : {}),
        ...(payload.context?.projectId ? { projectId: payload.context.projectId } : {}),
      }

      if (isSide) {
        uiStore.openSidePanel(payload.pluginId, payload.panelId, panelContext)
      } else {
        uiStore.openPanel(payload.pluginId, payload.panelId, panelContext)
      }
      return true
    }
    default:
      return false
  }
}
