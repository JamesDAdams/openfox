import { getSetting, SETTINGS_KEYS } from '../db/settings.js'
import { isProxyReachable } from './proxy-probe.js'

/**
 * The proxy to route through right now, or undefined for a direct connection.
 *
 * With auto-detect on, a configured proxy that is not listening is skipped instead of failing every
 * request — the common case for people who switch between a work proxy and a personal machine.
 */
export async function resolveProxyUrl(): Promise<string | undefined> {
  const proxyUrl = getSetting(SETTINGS_KEYS.PROXY_URL) ?? undefined
  if (!proxyUrl) return undefined
  const autoDetect = getSetting(SETTINGS_KEYS.PROXY_AUTO_DETECT) === 'true'
  if (!autoDetect) return proxyUrl
  return (await isProxyReachable(proxyUrl)) ? proxyUrl : undefined
}
