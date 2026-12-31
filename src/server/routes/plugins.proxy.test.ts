import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import express from 'express'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { createPluginRoutes } from './plugins.js'
import type { PluginHost } from '../plugins/host.js'
import type { PluginUiPanel } from '../../shared/plugin.js'
import type { Config } from '../../shared/types.js'

const PLUGIN_ID = 'openfox-open-artifacts'
const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }

interface Recorded {
  method: string
  url: string
  host: string | undefined
  origin: string | undefined
  accept: string | undefined
  contentType: string | undefined
  body: string
}

const recorded: Recorded[] = []
let sseEnded = false

function panelWithPolicy(): PluginUiPanel {
  return {
    id: 'artifact-viewer',
    pluginId: PLUGIN_ID,
    title: { en: 'Open Artifacts', fr: 'Open Artifacts' },
    kind: 'iframe',
    proxy: {
      apiPrefixes: ['/api/open-artifacts.'],
      hostPatterns: ['*.type.localhost', '*.frame.localhost'],
      sameOriginWrites: true,
    },
  }
}

function createApp(panels: PluginUiPanel[]): express.Express {
  const host = {
    getUiContributions: () => ({ panels }),
    getPlugins: () => [{ id: PLUGIN_ID }],
  } as unknown as PluginHost
  const app = express()
  app.use(express.json())
  app.use('/api/plugins', createPluginRoutes({ config: { mode: 'production' } as Config, logger, host }))
  return app
}

describe('plugin proxy route', () => {
  let upstream: http.Server
  let upstreamPort: number
  let app: express.Express
  let server: http.Server
  let baseUrl: string

  beforeAll(async () => {
    upstream = http.createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        recorded.push({
          method: req.method ?? 'GET',
          url: req.url ?? '',
          host: req.headers.host,
          origin: req.headers.origin,
          accept: req.headers.accept,
          contentType: req.headers['content-type'],
          body: Buffer.concat(chunks).toString('utf8'),
        })
        const url = req.url ?? '/'
        if (url.startsWith('/api/open-artifacts.grants.list')) {
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ grants: [] }))
          return
        }
        if (url.startsWith('/sse')) {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-store',
            'X-Accel-Buffering': 'no',
          })
          res.write(': hello\n\n')
          setTimeout(() => {
            res.write('data: {"change":"files"}\n\n')
            sseEnded = true
            res.end()
          }, 300)
          return
        }
        if (url.startsWith('/boot.json')) {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(
            JSON.stringify({
              page: `http://127.0.0.1:${upstreamPort}/design/art_1/?open_artifacts_shell=x`,
              viewUrl: `http://127.0.0.1:${upstreamPort}/a/art_1`,
              root: '/home/user/artifacts/art_1',
            }),
          )
          return
        }
        if (url.startsWith('/design/')) {
          res
            .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
            .end('<html><head><title>design</title></head><body>editor</body></html>')
          return
        }
        if (url.startsWith('/empty')) {
          res.writeHead(204).end()
          return
        }
        if (url.startsWith('/page.html')) {
          res
            .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
            .end(
              [
                '<html><head>',
                '<script src="/api/open-artifacts.artifacts.thumbnail.view?id=art_1"></script>',
                '<script src="/api/plugins/openfox-open-artifacts/assets/panel.js"></script>',
                '<link rel="stylesheet" href="/_open-artifacts/shell/assets/index.css">',
                '</head><body>shell</body></html>',
              ].join('\n'),
            )
          return
        }
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
      })
    })
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', () => resolve()))
    upstreamPort = (upstream.address() as AddressInfo).port
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => upstream.close(() => resolve()))
  })

  beforeAll(async () => {
    app = createApp([panelWithPolicy()])
    server = app.listen(0)
    await new Promise<void>((resolve) => server.once('listening', () => resolve()))
    baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  afterEach(() => {
    recorded.length = 0
    sseEnded = false
    vi.restoreAllMocks()
  })

  function proxyUrl(target: string): string {
    return `${baseUrl}/api/plugins/${PLUGIN_ID}/proxy?url=${encodeURIComponent(target)}`
  }

  it('relays a declared upstream API call to the loopback daemon', async () => {
    const target = `http://127.0.0.1:${upstreamPort}/api/open-artifacts.grants.list?id=art_1`
    const response = await fetch(proxyUrl(target))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ grants: [] })
    expect(recorded[0]?.url).toBe('/api/open-artifacts.grants.list?id=art_1')
  })

  it('refuses a target that is not loopback', async () => {
    const response = await fetch(proxyUrl('http://example.com/api/open-artifacts.grants.list'))
    expect(response.status).toBe(403)
    expect(recorded).toHaveLength(0)
  })

  it('returns an empty response for a status that carries no body', async () => {
    const response = await fetch(proxyUrl(`http://127.0.0.1:${upstreamPort}/empty`))
    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
  })

  it('sends the upstream origin on writes only when the plugin declares it', async () => {
    const target = `http://127.0.0.1:${upstreamPort}/api/open-artifacts.grants.list`
    const declared = await fetch(proxyUrl(target), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ id: 'art_1' }),
    })
    expect(declared.status).toBe(200)
    expect(recorded[0]?.origin).toBe(`http://127.0.0.1:${upstreamPort}`)
    expect(recorded[0]?.contentType).toBe('application/json')

    recorded.length = 0
    const plainApp = createApp([
      { id: 'plain', pluginId: PLUGIN_ID, title: { en: 'Plain', fr: 'Simple' }, kind: 'iframe' },
    ])
    const plainServer = plainApp.listen(0)
    await new Promise<void>((resolve) => plainServer.once('listening', () => resolve()))
    const plainBase = `http://localhost:${(plainServer.address() as AddressInfo).port}`
    const plainResponse = await fetch(`${plainBase}/api/plugins/${PLUGIN_ID}/proxy?url=${encodeURIComponent(target)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: plainBase },
      body: JSON.stringify({ id: 'art_1' }),
    })
    expect(plainResponse.status).toBe(200)
    expect(recorded[0]?.origin).toBeUndefined()
    await new Promise<void>((resolve) => plainServer.close(() => resolve()))
  })

  it('rewrites only what the plugin declared in the proxied HTML', async () => {
    const response = await fetch(proxyUrl(`http://127.0.0.1:${upstreamPort}/page.html`))
    expect(response.status).toBe(200)
    const html = await response.text()
    expect(html).toContain('var apiPrefixes = ["/api/open-artifacts."]')
    expect(html).toContain('var hostPatterns = ["*.frame.localhost","*.type.localhost"]')
    expect(html).toContain(
      `src="/api/plugins/${PLUGIN_ID}/proxy/o/${encodeURIComponent(
        `http://127.0.0.1:${upstreamPort}`,
      )}/api/open-artifacts.artifacts.thumbnail.view?id=art_1"`,
    )
    expect(html).toContain('<script src="/api/plugins/openfox-open-artifacts/assets/panel.js"></script>')
    expect(html).toContain(
      `href="/api/plugins/${PLUGIN_ID}/proxy/o/${encodeURIComponent(
        `http://127.0.0.1:${upstreamPort}`,
      )}/_open-artifacts/shell/assets/index.css"`,
    )
  })

  it('leaves the page untouched for a plugin that declares nothing', async () => {
    const plainApp = createApp([
      { id: 'plain', pluginId: PLUGIN_ID, title: { en: 'Plain', fr: 'Simple' }, kind: 'iframe' },
    ])
    const plainServer = plainApp.listen(0)
    await new Promise<void>((resolve) => plainServer.once('listening', () => resolve()))
    const plainBase = `http://localhost:${(plainServer.address() as AddressInfo).port}`
    const response = await fetch(
      `${plainBase}/api/plugins/${PLUGIN_ID}/proxy?url=${encodeURIComponent(
        `http://127.0.0.1:${upstreamPort}/page.html`,
      )}`,
    )
    const html = await response.text()
    expect(html).toContain('<script src="/api/open-artifacts.artifacts.thumbnail.view?id=art_1"></script>')
    expect(html).toContain('var apiPrefixes = []')
    await new Promise<void>((resolve) => plainServer.close(() => resolve()))
  })

  it('streams a live event stream instead of buffering it', async () => {
    const response = await fetch(proxyUrl(`http://127.0.0.1:${upstreamPort}/sse`))
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    const reader = response.body?.getReader()
    expect(reader).toBeDefined()
    const first = await reader!.read()
    expect(new TextDecoder().decode(first.value)).toContain('hello')
    expect(sseEnded).toBe(false)
    await reader!.cancel()
  })

  it('keeps the name in the Host header for a type host page', async () => {
    const response = await fetch(proxyUrl(`http://design.type.localhost:${upstreamPort}/design/art_1`))
    expect(response.status).toBe(200)
    expect(recorded[0]?.host).toBe(`design.type.localhost:${upstreamPort}`)
  })

  it('falls back to loopback with the same Host when the name does not resolve', async () => {
    const realFetch = globalThis.fetch
    const stub = (input: unknown, init?: unknown): Promise<Response> => {
      const href =
        typeof input === 'string' ? input : input instanceof URL ? input.href : ((input as { url?: string }).url ?? '')
      if (href.includes('design.type.localhost')) return Promise.reject(new TypeError('fetch failed'))
      return (realFetch as unknown as (value: unknown, options?: unknown) => Promise<Response>)(input, init)
    }
    vi.spyOn(globalThis, 'fetch').mockImplementation(stub as unknown as typeof globalThis.fetch)

    const response = await realFetch(proxyUrl(`http://design.type.localhost:${upstreamPort}/design/art_1`))
    expect(response.status).toBe(200)
    expect(recorded[0]?.host).toBe(`design.type.localhost:${upstreamPort}`)
    expect(await response.text()).toContain('editor')
  })

  it('relays a path-style URL and keeps the upstream path, query and Host', async () => {
    const originKey = encodeURIComponent(`http://127.0.0.1:${upstreamPort}`)
    const target = `${baseUrl}/api/plugins/${PLUGIN_ID}/proxy/o/${originKey}/page.html?open_artifacts_shell=http%3A%2F%2Fpanel.example%3A10369&x=1`
    const response = await fetch(target)
    expect(response.status).toBe(200)
    expect(recorded[0]?.url).toBe('/page.html?open_artifacts_shell=http%3A%2F%2Fpanel.example%3A10369&x=1')
    const html = await response.text()
    expect(html).toContain(
      `/api/plugins/${PLUGIN_ID}/proxy/o/${encodeURIComponent(`http://127.0.0.1:${upstreamPort}`)}/_open-artifacts/shell/assets/index.css`,
    )
  })

  it('relays a named host through the path-style URL and refuses an explicit non-loopback origin', async () => {
    const originKey = encodeURIComponent(`http://design.type.localhost:${upstreamPort}`)
    const ok = await fetch(`${baseUrl}/api/plugins/${PLUGIN_ID}/proxy/o/${originKey}/design/art_1`)
    expect(ok.status).toBe(200)
    expect(recorded[0]?.host).toBe(`design.type.localhost:${upstreamPort}`)

    const badKey = encodeURIComponent('http://example.com')
    const denied = await fetch(`${baseUrl}/api/plugins/${PLUGIN_ID}/proxy/o/${badKey}/api/open-artifacts.grants.list`)
    expect(denied.status).toBe(403)
  })

  it('refuses a write whose Origin is not the page origin and accepts the same-origin one', async () => {
    const target = `http://127.0.0.1:${upstreamPort}/api/open-artifacts.grants.list`
    const forged = await fetch(proxyUrl(target), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://evil.example' },
      body: JSON.stringify({ id: 'art_1' }),
    })
    expect(forged.status).toBe(403)
    expect(recorded).toHaveLength(0)
    const missing = await fetch(proxyUrl(target), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'art_1' }),
    })
    expect(missing.status).toBe(403)
    expect(recorded).toHaveLength(0)
    const allowed = await fetch(proxyUrl(target), {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl },
      body: JSON.stringify({ id: 'art_1' }),
    })
    expect(allowed.status).toBe(200)
    expect(recorded).toHaveLength(1)
  })

  it('mints a panel credential only for a same-origin request (local mode returns no cookie)', async () => {
    const sessionUrl = `${baseUrl}/api/plugins/${PLUGIN_ID}/proxy-session`
    const forged = await fetch(sessionUrl, {
      method: 'POST',
      headers: { origin: 'http://evil.example' },
    })
    expect(forged.status).toBe(403)
    const ok = await fetch(sessionUrl, { method: 'POST', headers: { origin: baseUrl } })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ ok: true, required: false })
    expect(ok.headers.get('set-cookie')).toBeNull()
  })

  it('rewrites absolute upstream URLs in a JSON payload served through the relay', async () => {
    const response = await fetch(proxyUrl(`http://127.0.0.1:${upstreamPort}/boot.json`))
    expect(response.status).toBe(200)
    const body = (await response.json()) as { page: string; viewUrl: string; root: string }
    expect(body.page).toBe(
      `/api/plugins/${PLUGIN_ID}/proxy/o/${encodeURIComponent(`http://127.0.0.1:${upstreamPort}`)}/design/art_1/?open_artifacts_shell=x`,
    )
    expect(body.viewUrl).toBe(
      `/api/plugins/${PLUGIN_ID}/proxy/o/${encodeURIComponent(`http://127.0.0.1:${upstreamPort}`)}/a/art_1`,
    )
    expect(body.root).toBe('/home/user/artifacts/art_1')
  })
})
