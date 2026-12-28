import { connect } from 'node:net'
import { logger } from './logger.js'

/** How long to wait for a TCP handshake before deciding the proxy is not running. */
const PROXY_PROBE_TIMEOUT_MS = 1000

/**
 * How long a verdict stays usable.
 *
 * A proxy is left up or cut for long stretches, so neither verdict is worth re-checking on every
 * request: a handshake per call is a wasted round trip (and, when the proxy is down, up to a second
 * of timeout per request). The positive verdict holds for minutes; the negative one is short — long
 * enough to stop paying for a dead proxy, short enough that starting it again is picked up within
 * half a minute without any action from the user.
 */
const PROXY_POSITIVE_TTL_MS = 5 * 60_000
const PROXY_NEGATIVE_TTL_MS = 30_000

let _probeCache: { url: string; reachable: boolean; expiresAt: number } | undefined
let _probeInFlight: { url: string; promise: Promise<boolean> } | undefined

/** Host and port of a proxy URL, or undefined when the URL does not name a usable endpoint. */
function proxyEndpoint(proxyUrl: string): { host: string; port: number } | undefined {
  let parsed: URL
  try {
    parsed = new URL(proxyUrl)
  } catch {
    return undefined
  }
  const port = parsed.port
    ? Number(parsed.port)
    : parsed.protocol === 'https:'
      ? 443
      : parsed.protocol === 'http:'
        ? 80
        : NaN
  if (!parsed.hostname || !Number.isInteger(port) || port <= 0) return undefined
  return { host: parsed.hostname, port }
}

/**
 * Whether something is listening on the proxy endpoint.
 *
 * A TCP handshake is enough: it needs no protocol knowledge, costs one round trip on loopback, and
 * answers exactly the question that matters — is the proxy process up. Handshakes are coalesced and
 * cached so bursts of requests do not turn into a flood of connect attempts.
 *
 * `fresh` bypasses the cache for the one caller that must not be lied to — the "Test" button, which
 * is asked precisely when the cached verdict may have gone stale.
 */
export async function isProxyReachable(proxyUrl: string, options?: { fresh?: boolean }): Promise<boolean> {
  const endpoint = proxyEndpoint(proxyUrl)
  if (!endpoint) return false

  if (options?.fresh) resetProxyProbeCache()
  if (_probeCache && _probeCache.url === proxyUrl && _probeCache.expiresAt > Date.now()) {
    return _probeCache.reachable
  }
  if (_probeInFlight && _probeInFlight.url === proxyUrl) return _probeInFlight.promise

  const promise = new Promise<boolean>((resolve) => {
    const socket = connect({ host: endpoint.host, port: endpoint.port })
    let settled = false
    const finish = (reachable: boolean) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(reachable)
    }
    socket.setTimeout(PROXY_PROBE_TIMEOUT_MS, () => finish(false))
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })

  _probeInFlight = { url: proxyUrl, promise }
  const reachable = await promise.finally(() => {
    if (_probeInFlight?.url === proxyUrl) _probeInFlight = undefined
  })
  // Both verdicts are cached, with their own lifetime: a proxy does not appear or vanish between two
  // requests, so probing on every call only burns a handshake (and a timeout when it is down).
  const ttl = reachable ? PROXY_POSITIVE_TTL_MS : PROXY_NEGATIVE_TTL_MS
  _probeCache = { url: proxyUrl, reachable, expiresAt: Date.now() + ttl }
  if (!reachable) logger.info('[proxy] Proxy endpoint is not reachable, using a direct connection')
  return reachable
}

export function resetProxyProbeCache(): void {
  _probeCache = undefined
  _probeInFlight = undefined
}
