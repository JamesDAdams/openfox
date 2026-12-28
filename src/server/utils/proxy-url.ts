import { getSetting, SETTINGS_KEYS } from '../db/settings.js'
import { isProxyReachable } from './proxy-probe.js'

/**
 * The proxy to route through right now, or undefined for a direct connection.
 *
 * With auto-detect on, a configured proxy that is not listening is skipped instead of failing every
 * request — the common case for people who switch between a work proxy and a personal machine.
 *
 * `fresh` forces a new probe instead of the cached verdict (used by the connectivity test button
 * and right after a proxy setting changes).
 */
export async function resolveProxyUrl(options?: { fresh?: boolean }): Promise<string | undefined> {
  const proxyUrl = getSetting(SETTINGS_KEYS.PROXY_URL) ?? undefined
  if (!proxyUrl) return undefined
  const autoDetect = getSetting(SETTINGS_KEYS.PROXY_AUTO_DETECT) === 'true'
  if (!autoDetect) return proxyUrl
  return (await isProxyReachable(proxyUrl, options)) ? proxyUrl : undefined
}
