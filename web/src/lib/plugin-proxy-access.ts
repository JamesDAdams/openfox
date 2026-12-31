import { useEffect, useState } from 'react'
import { authFetch, getSessionToken } from './api'

function isPluginProxySrc(pluginId: string, src: string | undefined): boolean {
  if (!src) return false
  const prefix = `/api/plugins/${encodeURIComponent(pluginId)}/proxy`
  return src === prefix || src.startsWith(`${prefix}?`) || src.startsWith(`${prefix}/`)
}

/**
 * Before loading a plugin panel through the OpenFox proxy in a password-protected
 * network session, ask the server for the plugin's HttpOnly panel cookie (the
 * iframe navigation cannot carry the session header, and the session token never
 * goes in a URL). Local mode needs no credential and answers without a cookie.
 */
export function usePluginProxyAccess(pluginId: string | undefined, proxySrc: string | undefined): boolean {
  const needsGrant = Boolean(pluginId && proxySrc && isPluginProxySrc(pluginId, proxySrc))
  const grantKey = needsGrant ? `${pluginId}\n${proxySrc}` : ''
  const [grantedKey, setGrantedKey] = useState<string | null>(null)

  useEffect(() => {
    if (!needsGrant || !pluginId) return
    const token = getSessionToken()
    if (!token) {
      setGrantedKey(grantKey)
      return
    }
    let cancelled = false
    const grant = async () => {
      try {
        await authFetch(`/api/plugins/${encodeURIComponent(pluginId)}/proxy-session`, { method: 'POST' })
      } catch {
        // Fall through: the iframe request will surface any auth failure.
      }
      if (!cancelled) setGrantedKey(grantKey)
    }
    void grant()
    return () => {
      cancelled = true
    }
  }, [needsGrant, pluginId, grantKey])

  return !needsGrant || grantedKey === grantKey
}
