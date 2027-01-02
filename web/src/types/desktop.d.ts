export type DesktopUpdateStatus =
  'idle' | 'checking' | 'available' | 'upToDate' | 'downloading' | 'downloaded' | 'error'

export interface DesktopUpdateState {
  status: DesktopUpdateStatus
  currentVersion: string
  version?: string
  percent?: number
  error?: string
}

export interface DesktopInfo {
  isDesktop: true
  platform?: string
  version: string
  managedServer: boolean
  serverUrl: string
  updateState: DesktopUpdateState
}

export interface DesktopBrowserBounds {
  visible: boolean
  x: number
  y: number
  width: number
  height: number
}

export interface DesktopBrowserState {
  open: boolean
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  agentActive: boolean
  lastAction: string | null
  stopped: boolean
}

export interface DesktopBrowserRule {
  mode: 'allow' | 'deny'
  pattern: string
}

export interface DesktopBrowserCookieSummary {
  domain: string
  count: number
}

export interface DesktopBrowserBridge {
  getState: () => Promise<DesktopBrowserState>
  setBounds: (bounds: DesktopBrowserBounds) => void
  navigate: (url: string) => Promise<void>
  back: () => Promise<void>
  forward: () => Promise<void>
  reload: () => Promise<void>
  stop: () => Promise<void>
  resume: () => Promise<void>
  close: () => Promise<void>
  getDefaultDownloadLocation?: () => Promise<string>
  pickDownloadLocation?: () => Promise<string | null>
  clearBrowsingData?: () => Promise<void>
  listCookies?: () => Promise<DesktopBrowserCookieSummary[]>
  clearDomainCookies?: (domain: string) => Promise<void>
  syncSettings?: (settings: {
    openLinksIn?: 'external' | 'builtin'
    downloadLocation?: string
    downloadFileRules?: DesktopBrowserRule[]
  }) => void
  onState: (listener: (state: DesktopBrowserState) => void) => () => void
}

export interface DesktopSpeechSyncResult {
  registered: string[]
  failed: Array<{ shortcut: string; error: string }>
}

export interface DesktopSpeechBridge {
  syncSettings: (settings: { enabled: boolean; shortcuts: string[] }) => Promise<DesktopSpeechSyncResult>
  updateOverlay: (payload: { active: boolean; text: string; state: string }) => void
  finish: (payload: { text: string }) => Promise<void>
  onToggle: (listener: () => void) => () => void
}

export interface OpenFoxDesktopBridge {
  isDesktop: true
  platform?: string
  getInfo: () => Promise<DesktopInfo>
  checkForUpdates: () => Promise<DesktopUpdateState>
  downloadUpdate: () => Promise<DesktopUpdateState>
  installUpdate: () => Promise<void>
  openExternal: (url: string) => Promise<void>
  onUpdateState: (listener: (state: DesktopUpdateState) => void) => () => void
  browser?: DesktopBrowserBridge
  speech?: DesktopSpeechBridge
}

declare global {
  interface Window {
    openfoxDesktop?: OpenFoxDesktopBridge
  }
}
