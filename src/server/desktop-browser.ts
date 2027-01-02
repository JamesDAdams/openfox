export interface DesktopBrowserBridgeInfo {
  url: string
  token: string
}

let activeBridge: DesktopBrowserBridgeInfo | null = null

export function isLoopbackBridgeUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:') return false
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'
  } catch {
    return false
  }
}

export function registerDesktopBrowserBridge(info: DesktopBrowserBridgeInfo): boolean {
  if (!isLoopbackBridgeUrl(info.url) || !info.token.trim()) return false
  activeBridge = {
    url: info.url.replace(/\/+$/, ''),
    token: info.token.trim(),
  }
  return true
}

export function unregisterDesktopBrowserBridge(url?: string): void {
  if (!activeBridge) return
  if (url && activeBridge.url !== url.replace(/\/+$/, '')) return
  activeBridge = null
}

export function getDesktopBrowserBridge(): DesktopBrowserBridgeInfo | null {
  return activeBridge
}

export function isDesktopBrowserAvailable(): boolean {
  return activeBridge !== null
}

export interface DesktopBrowserCallResult {
  ok: boolean
  data?: unknown
  error?: string
}

export async function callDesktopBrowser(
  action: string,
  params: Record<string, unknown> = {},
  fetchImpl: typeof fetch = fetch,
): Promise<DesktopBrowserCallResult> {
  if (!activeBridge) {
    return { ok: false, error: 'OpenFox Desktop browser bridge is not connected.' }
  }
  try {
    const res = await fetchImpl(`${activeBridge.url}/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeBridge.token}`,
      },
      body: JSON.stringify({ ...params, action }),
      signal: AbortSignal.timeout(45_000),
    })
    const payload = (await res.json()) as DesktopBrowserCallResult
    return payload
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

export async function stopDesktopBrowser(fetchImpl: typeof fetch = fetch): Promise<DesktopBrowserCallResult> {
  if (!activeBridge) {
    return { ok: false, error: 'OpenFox Desktop browser bridge is not connected.' }
  }
  try {
    const res = await fetchImpl(`${activeBridge.url}/stop`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${activeBridge.token}` },
      signal: AbortSignal.timeout(5_000),
    })
    return (await res.json()) as DesktopBrowserCallResult
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
