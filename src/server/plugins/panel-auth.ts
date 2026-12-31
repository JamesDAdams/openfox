/**
 * Credentials for plugin iframe panel navigations.
 *
 * A sandboxed iframe cannot attach the `x-session-token` header, and a session
 * token must never be placed in a document URL (history, logs, Referer). The
 * web app therefore asks the server — with its normal session header — for a
 * dedicated panel token, stored in an HttpOnly, SameSite=Strict cookie scoped to
 * one plugin's proxy path. The token is signed over a distinct message, only
 * accepted on that path, never valid as a session token and never forwarded
 * upstream.
 */
export const PLUGIN_PROXY_COOKIE = 'openfox_plugin_proxy'

const PLUGIN_PROXY_PATH = /^\/plugins\/([^/]+)\/proxy(?:\/.*)?$/

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {}
  if (!header) return cookies
  for (const part of header.split(';')) {
    const separator = part.indexOf('=')
    if (separator <= 0) continue
    const name = part.slice(0, separator).trim()
    if (!name) continue
    const rawValue = part.slice(separator + 1).trim()
    try {
      cookies[name] = decodeURIComponent(rawValue)
    } catch {
      cookies[name] = rawValue
    }
  }
  return cookies
}

export function pluginProxyCookieToken(
  path: string,
  cookieHeader: string | string[] | undefined,
): { pluginId: string; token: string } | undefined {
  const match = PLUGIN_PROXY_PATH.exec(path)
  if (!match) return undefined
  const rawPluginId = match[1]
  if (!rawPluginId) return undefined
  let pluginId = rawPluginId
  try {
    pluginId = decodeURIComponent(rawPluginId)
  } catch {
    /* keep raw */
  }
  const header = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader
  const token = parseCookieHeader(header)[PLUGIN_PROXY_COOKIE]
  return token && token.length > 0 ? { pluginId, token } : undefined
}

export function buildPluginProxyCookie(token: string, pluginId: string, secure: boolean): string {
  const attributes = [
    `${PLUGIN_PROXY_COOKIE}=${encodeURIComponent(token)}`,
    `Path=/api/plugins/${encodeURIComponent(pluginId)}/proxy`,
    'HttpOnly',
    'SameSite=Strict',
  ]
  if (secure) attributes.push('Secure')
  return attributes.join('; ')
}
