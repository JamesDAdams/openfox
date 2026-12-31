import { useMemo } from 'react'
import { Modal } from '../shared/SelfContainedModal'
import { usePlugins } from '../../hooks/usePlugins'
import { useLocalizedString } from '../../hooks/useLocalizedString'
import { usePluginUiStore, type ActivePluginPanel } from '../../stores/pluginUi'
import { getSessionToken } from '../../lib/api'
import { DeclarativeRenderer } from './DeclarativeRenderer'
import {
  extractScopedValues,
  findPanelContribution,
  nodeDeclarativeKey,
  panelPluginId,
  resolvePanelView,
  useInitPanelContent,
  usePluginProxyAccess,
  type PluginActionContext,
} from './plugin-ui-utils'
import type { PluginUiPanel } from '@shared/plugin.js'

const PANEL_SIZES: Record<NonNullable<PluginUiPanel['size']>, 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | 'full'> = {
  sm: 'sm',
  md: 'md',
  lg: 'lg',
  xl: 'xl',
  '2xl': '2xl',
  '3xl': '3xl',
  full: 'full',
}

interface PluginPanelHostContentProps {
  activePanel: ActivePluginPanel
  panel: PluginUiPanel
  targetPluginId: string
  panelContext: PluginActionContext
}

function PluginPanelHostContent({ activePanel, panel, targetPluginId, panelContext }: PluginPanelHostContentProps) {
  const closePanel = usePluginUiStore((state) => state.closePanel)
  const publishedValues = usePluginUiStore((state) => state.values)
  const localize = useLocalizedString()
  const token = getSessionToken()

  const context: PluginActionContext & { pluginId: string } = { pluginId: targetPluginId, ...panelContext }
  const values = extractScopedValues(publishedValues, targetPluginId, activePanel.panelId, panelContext.sessionId)
  const { resolvedIframe, sandboxAttr, contentNodes, footerNodes } = resolvePanelView(
    panel,
    values,
    targetPluginId,
    token,
    panelContext,
  )
  const proxyAccessReady = usePluginProxyAccess(targetPluginId, resolvedIframe?.src)

  const handleClose = () => {
    usePluginUiStore.getState().clearPanel(activePanel.pluginId, activePanel.panelId)
    closePanel()
  }

  return (
    <Modal
      isOpen
      onClose={handleClose}
      size={PANEL_SIZES[panel.size ?? 'md']}
      title={localize(panel.title)}
      footer={
        footerNodes.length > 0 ? (
          <div className="flex flex-col gap-2">
            {footerNodes.map((node, index) => (
              <DeclarativeRenderer
                key={nodeDeclarativeKey(node, index)}
                node={node}
                values={values}
                context={context}
              />
            ))}
          </div>
        ) : undefined
      }
    >
      {resolvedIframe ? (
        <iframe
          src={proxyAccessReady ? resolvedIframe.src : undefined}
          sandbox={sandboxAttr}
          className="w-full h-[78vh] border-0 rounded bg-bg-primary"
          title={localize(panel.title)}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {contentNodes.map((node, index) => (
            <DeclarativeRenderer key={nodeDeclarativeKey(node, index)} node={node} values={values} context={context} />
          ))}
        </div>
      )}
    </Modal>
  )
}

export function PluginPanelHost() {
  const { contributions } = usePlugins()
  const activePanel = usePluginUiStore((state) => state.activePanel)

  const panel = useMemo(
    () => (activePanel ? findPanelContribution(contributions.panels, activePanel) : undefined),
    [activePanel, contributions.panels],
  )

  const targetPluginId = panelPluginId(panel, activePanel)
  const panelContext: PluginActionContext = { ...(activePanel?.context ?? {}) }

  useInitPanelContent(
    targetPluginId,
    activePanel?.panelId,
    Boolean(activePanel && !activePanel.skipInitPanel),
    panelContext,
  )

  if (!activePanel || !panel || !targetPluginId || panel.placement === 'side') return null

  return (
    <PluginPanelHostContent
      key={`${targetPluginId}:${activePanel.panelId}`}
      activePanel={activePanel}
      panel={panel}
      targetPluginId={targetPluginId}
      panelContext={panelContext}
    />
  )
}
