import type { PluginIframeSandboxToken } from '@shared/plugin.js'

const SAFE_SANDBOX_TOKENS = new Set<string>([
  'allow-scripts',
  'allow-forms',
  'allow-same-origin',
  'allow-downloads',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-modals',
])

const DEFAULT_SANDBOX = 'allow-scripts allow-forms'

/**
 * Resolve an iframe `sandbox` attribute from a plugin's requested tokens,
 * stripping anything outside the safe allowlist.
 */
export function resolveSandboxAttribute(
  tokens: PluginIframeSandboxToken[] | undefined,
  fallback = DEFAULT_SANDBOX,
): string {
  if (!tokens || tokens.length === 0) return fallback
  const filtered = tokens.filter((token) => SAFE_SANDBOX_TOKENS.has(token))
  return filtered.length > 0 ? Array.from(new Set(filtered)).join(' ') : fallback
}

export function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase()
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.localhost')
  )
}

export function isBrowserOnLoopback(): boolean {
  if (typeof window === 'undefined') return true
  return isLoopbackHostname(window.location.hostname)
}

export function isHttpLoopbackUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && isLoopbackHostname(parsed.hostname)
  } catch {
    return false
  }
}

export interface ResolvePluginIframeUrlOptions {
  allowDirectLoopback?: boolean | undefined
  token?: string | null | undefined
  context?: {
    sessionId?: string | undefined
    projectId?: string | undefined
    workdir?: string | undefined
  }
}

export interface ResolvedPluginIframeUrl {
  src: string
  /** Original external URL when applicable (for "Open in browser" buttons). */
  externalUrl?: string
  /** True when a loopback target URL was routed through the OpenFox proxy for a remote browser. */
  proxiedForRemote: boolean
}

/**
 * Compute the iframe `src` for a plugin panel.
 * - Relative paths resolve to `/api/plugins/<id>/assets/<path>`.
 * - Absolute HTTP(S) URLs targeting loopback load directly when the plugin
 *   opts into `allowDirectLoopback` AND the browser itself is on loopback
 *   (preserving native `postMessage` and origin semantics).
 * - Otherwise HTTP(S) URLs route through `/api/plugins/<id>/proxy?url=...` so
 *   LAN/remote browsers can still reach loopback services hosted alongside OpenFox.
 */
/**
 * Path-style relay URL for an upstream absolute URL (see server proxy-policy):
 * the upstream pathname stays in the path so relative resources and the
 * document query string survive the relay.
 */
export function pluginProxyPath(pluginId: string, target: string): string {
  const url = new URL(target)
  return `/api/plugins/${encodeURIComponent(pluginId)}/proxy/o/${encodeURIComponent(url.origin)}${url.pathname}${url.search}${url.hash}`
}

export function resolvePluginIframeUrl(
  pluginId: string,
  url: string,
  options: ResolvePluginIframeUrlOptions = {},
): ResolvedPluginIframeUrl {
  const trimmed = url.trim()
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    const loopbackTarget = isHttpLoopbackUrl(trimmed)
    if (options.allowDirectLoopback && loopbackTarget && isBrowserOnLoopback()) {
      return { src: trimmed, externalUrl: trimmed, proxiedForRemote: false }
    }
    return {
      src: pluginProxyPath(pluginId, trimmed),
      externalUrl: trimmed,
      proxiedForRemote: loopbackTarget && !isBrowserOnLoopback(),
    }
  }

  const params = new URLSearchParams()
  if (options.token) params.set('token', options.token)
  if (options.context?.sessionId) params.set('sessionId', options.context.sessionId)
  if (options.context?.projectId) params.set('projectId', options.context.projectId)
  if (options.context?.workdir) params.set('workdir', options.context.workdir)
  const query = params.toString()
  return {
    src: `/api/plugins/${encodeURIComponent(pluginId)}/assets/${trimmed.replace(/^\//, '')}${query ? `?${query}` : ''}`,
    proxiedForRemote: false,
  }
}
