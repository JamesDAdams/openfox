import { logger } from '../utils/logger.js'
import { getSetting, SETTINGS_KEYS } from '../db/settings.js'
import { fetch as undiciFetch, ProxyAgent } from 'undici'
import { resolveProxyUrl } from '../utils/proxy-url.js'
import { resetProxyProbeCache } from '../utils/proxy-probe.js'

export { resolveProxyUrl } from '../utils/proxy-url.js'
export { isProxyReachable } from '../utils/proxy-probe.js'

let _cachedProxyUrl: string | undefined
let _cachedAgent: ProxyAgent | undefined

function getProxyAgent(proxyUrl: string | undefined): ProxyAgent | undefined {
  if (!proxyUrl) {
    if (_cachedAgent) {
      _cachedAgent.destroy().catch((err: unknown) => {
        logger.warn('[proxy] Failed to destroy old proxy agent', { error: err })
      })
      _cachedAgent = undefined
      _cachedProxyUrl = undefined
    }
    return undefined
  }

  if (proxyUrl !== _cachedProxyUrl) {
    if (_cachedAgent) {
      _cachedAgent.destroy().catch((err: unknown) => {
        logger.warn('[proxy] Failed to destroy old proxy agent', { error: err })
      })
    }
    _cachedProxyUrl = proxyUrl
    _cachedAgent = new ProxyAgent({ uri: proxyUrl, requestTls: { rejectUnauthorized: false } })
    logger.info('[proxy] Proxy agent created')
  }
  return _cachedAgent
}

const _originalFetch = globalThis.fetch

/** Statuses whose Response may not carry a body (RFC 9110 §6.3). */
const NULL_BODY_STATUSES = new Set([101, 103, 204, 205, 304])

/**
 * Rebuild an undici response with the global `Response` constructor.
 *
 * `undici`'s `fetch` returns its own `Response` class, which is not the one `globalThis` exposes.
 * Callers that identify responses with `instanceof Response` — the MCP SDK does exactly that when it
 * parses an OAuth error body — then treat a perfectly good response as a plain string and report
 * "[object Response]". Wrapping restores a single, native identity while keeping status, headers and
 * body intact.
 */
function toNativeResponse(response: Awaited<ReturnType<typeof undiciFetch>>): Response {
  if (response instanceof Response) return response
  // undici's ReadableStream type is the node:stream/web flavour, which the DOM `BodyInit` in the web
  // tsconfig does not accept; the value is the same stream either way.
  const body = (NULL_BODY_STATUSES.has(response.status) ? null : response.body) as unknown as ConstructorParameters<
    typeof Response
  >[0]
  const native = new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
  // The constructor cannot restore these, and redirect handling depends on them.
  Object.defineProperty(native, 'url', { value: response.url, configurable: true })
  Object.defineProperty(native, 'redirected', { value: response.redirected, configurable: true })
  return native
}

/**
 * Failures that mean "the proxy is not answering", as opposed to a genuine request failure.
 *
 * A proxy that shuts down between the probe and the request surfaces here, so the request can be
 * retried directly instead of failing even though a direct connection would have worked.
 */
const PROXY_UNAVAILABLE_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH'])

function isProxyUnavailable(error: unknown): boolean {
  const code = (error as { cause?: { code?: unknown } } | undefined)?.cause?.code
  return typeof code === 'string' && PROXY_UNAVAILABLE_CODES.has(code)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
globalThis.fetch = async function (input: any, init?: any): Promise<Response> {
  const proxyUrl = await resolveProxyUrl()
  const agent = getProxyAgent(proxyUrl)
  if (agent) {
    try {
      return toNativeResponse(await undiciFetch(input, { ...init, dispatcher: agent }))
    } catch (error) {
      if (!(await autoDetectEnabled()) || !isProxyUnavailable(error)) throw error
      // The proxy disappeared mid-flight: forget it and try once more, directly.
      logger.info('[proxy] Proxy refused the request, retrying with a direct connection')
      dropCachedAgent()
      resetProxyProbeCache()
      return _originalFetch(input, init)
    }
  }
  return _originalFetch(input, init)
}

function autoDetectEnabled(): boolean {
  return getSetting(SETTINGS_KEYS.PROXY_AUTO_DETECT) === 'true'
}

function dropCachedAgent(): void {
  _cachedAgent?.destroy().catch(() => {})
  _cachedAgent = undefined
  _cachedProxyUrl = undefined
}

export function __resetProxyCache(): void {
  dropCachedAgent()
  resetProxyProbeCache()
}
