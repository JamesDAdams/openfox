import http from 'node:http'
import https from 'node:https'
import { lookup as dnsLookup } from 'node:dns'
import type { LookupAddress, LookupOptions } from 'node:dns'
import { isIP } from 'node:net'
import { isLoopbackAddress, isPrivateAddress, validatePublicUrl } from './url-security.js'

const MAX_BODY_BYTES = 5 * 1024 * 1024

export type FetchPolicy = 'public' | 'loopback'

function blockedByPolicy(address: string, policy: FetchPolicy): boolean {
  if (policy === 'loopback') return !isLoopbackAddress(address)
  return isPrivateAddress(address)
}

function policyLookup(policy: FetchPolicy) {
  return (
    hostname: string,
    options: LookupOptions,
    callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
  ): void => {
    dnsLookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
      if (err) {
        callback(err, '', 4)
        return
      }
      const list = addresses as LookupAddress[]
      if (list.length === 0) {
        callback(new Error(`No address for ${hostname}`), '', 4)
        return
      }
      for (const entry of list) {
        if (blockedByPolicy(entry.address, policy)) {
          callback(new Error(`Blocked address ${entry.address} for ${hostname}`), '', 4)
          return
        }
      }
      if (options.all) {
        callback(null, list)
        return
      }
      const chosen = list[0]!
      callback(null, chosen.address, chosen.family)
    })
  }
}

async function assertLiteralAllowed(hostname: string, policy: FetchPolicy): Promise<void> {
  const bare = hostname.replace(/^\[|\]$/g, '')
  if (!isIP(bare)) return
  if (blockedByPolicy(bare, policy)) {
    throw new Error(`Blocked address ${bare}`)
  }
}

export async function safeFetch(
  urlString: string,
  init: {
    signal?: AbortSignal
    headers?: Record<string, string>
    method?: string
    body?: string
    policy?: FetchPolicy
  } = {},
): Promise<Response> {
  const policy = init.policy ?? 'public'
  if (policy === 'public') {
    const check = await validatePublicUrl(urlString)
    if (!check.valid) throw new Error(check.error ?? 'URL blocked by security policy')
  }

  const url = new URL(urlString)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('URL must use http:// or https:// protocol')
  }
  await assertLiteralAllowed(url.hostname, policy)

  const lib = url.protocol === 'https:' ? https : http
  const headers = { ...(init.headers ?? {}), 'Accept-Encoding': 'identity' }

  return await new Promise<Response>((resolve, reject) => {
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: init.method ?? 'GET',
        headers,
        lookup: policyLookup(policy),
        servername: isIP(url.hostname.replace(/^\[|\]$/g, '')) ? undefined : url.hostname,
      },
      (res) => {
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > MAX_BODY_BYTES) {
            req.destroy()
            reject(new Error('Response too large (exceeds 5MB limit)'))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => {
          const responseHeaders = new Headers()
          for (const [key, value] of Object.entries(res.headers)) {
            if (value === undefined) continue
            responseHeaders.set(key, Array.isArray(value) ? value.join(', ') : value)
          }
          resolve(
            new Response(Buffer.concat(chunks), {
              status: res.statusCode ?? 502,
              headers: responseHeaders,
            }),
          )
        })
      },
    )

    req.on('error', reject)
    if (init.signal) {
      if (init.signal.aborted) {
        req.destroy()
        reject(init.signal.reason ?? new Error('Aborted'))
        return
      }
      init.signal.addEventListener(
        'abort',
        () => {
          req.destroy()
          reject(init.signal?.reason ?? new Error('Aborted'))
        },
        { once: true },
      )
    }
    if (init.body) req.write(init.body)
    req.end()
  })
}
