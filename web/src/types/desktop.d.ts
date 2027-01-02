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

export interface OpenFoxDesktopBridge {
  isDesktop: true
  platform?: string
  getInfo: () => Promise<DesktopInfo>
  checkForUpdates: () => Promise<DesktopUpdateState>
  downloadUpdate: () => Promise<DesktopUpdateState>
  installUpdate: () => Promise<void>
  openExternal: (url: string) => Promise<void>
  onUpdateState: (listener: (state: DesktopUpdateState) => void) => () => void
}

declare global {
  interface Window {
    openfoxDesktop?: OpenFoxDesktopBridge
  }
}
