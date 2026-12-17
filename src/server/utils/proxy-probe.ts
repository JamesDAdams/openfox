import { connect } from 'node:net'
import { logger } from './logger.js'

/** How long to wait for a TCP handshake before deciding the proxy is not running. */
const PROXY_PROBE_TIMEOUT_MS = 1000

/**
 * How long a *reachable* verdict stays usable.
 *
 * Only positive results are cached. A negative one is re-probed every time, because "the proxy is
 * not running" is exactly the state that changes while OpenFox is open: the user starts their work
 * proxy client and expects the next request (in-process or in a child process) to go through it.
 */
const PROXY_PROBE_TTL_MS = 30_000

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
 */
export async function isProxyReachable(proxyUrl: string): Promise<boolean> {
  const endpoint = proxyEndpoint(proxyUrl)
  if (!endpoint) return false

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
  // A negative verdict is never cached: it is the one that goes stale the moment the proxy starts.
  _probeCache = reachable ? { url: proxyUrl, reachable, expiresAt: Date.now() + PROXY_PROBE_TTL_MS } : undefined
  if (!reachable) logger.info('[proxy] Proxy endpoint is not reachable, using a direct connection')
  return reachable
}

export function resetProxyProbeCache(): void {
  _probeCache = undefined
  _probeInFlight = undefined
}
