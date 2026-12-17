import { resolveProxyUrl } from './proxy-url.js'

/**
 * HTTP(S)_PROXY env vars for child processes that talk to the network (npm,
 * git, shell commands). Empty when no proxy is configured, or when auto-detect
 * is on and the configured proxy is not listening on this machine.
 */
export async function resolveProxyEnv(): Promise<Record<string, string>> {
  const proxyUrl = await resolveProxyUrl()
  if (!proxyUrl) return {}
  return { HTTP_PROXY: proxyUrl, HTTPS_PROXY: proxyUrl }
}
