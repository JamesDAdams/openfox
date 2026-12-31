import { Router, type Response as ExpressResponse } from 'express'
import { dirname, join, resolve, normalize, sep } from 'node:path'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import type { Config } from '../../shared/types.js'
import { serverT } from '../i18n.js'
import { openFolder } from '../utils/openFolder.js'
import { getGlobalConfigDir } from '../../cli/paths.js'
import { PluginHost } from '../plugins/host.js'
import { parseGithubUrl } from '../plugins/install.js'
import {
  buildProxyInterceptScript,
  parseProxyOriginKey,
  resolveProxyPolicy,
  rewriteProxiedHtml,
  rewriteProxiedJsonText,
  type ProxyRewriteContext,
} from '../plugins/proxy-policy.js'
import { buildPluginProxyCookie } from '../plugins/panel-auth.js'
import { currentPanelToken } from '../auth.js'

/** Connect/headers budget for one proxied request. Live streams are exempt (see below). */
const PROXY_TIMEOUT_MS = 10_000
const MAX_PROXY_REDIRECTS = 5
const NULL_BODY_STATUSES = new Set([204, 205, 304])
/** Response headers worth keeping; nothing that could leak upstream credentials. */
const FORWARDED_RESPONSE_HEADERS = ['cache-control', 'etag', 'last-modified', 'x-accel-buffering'] as const

const SAFE_PROXY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function isSecureRequest(req: { secure?: boolean; headers: Record<string, unknown> }): boolean {
  return req.secure === true || req.headers['x-forwarded-proto'] === 'https'
}

/**
 * Writes through the relay (and panel-credential minting) must come from the
 * OpenFox page itself: the browser's Origin header must name the host the
 * request was sent to. Session authentication is checked separately.
 */
function hasAllowedWriteOrigin(req: {
  headers: Record<string, unknown>
  get: (name: string) => string | undefined
}): boolean {
  const origin = req.headers['origin']
  if (typeof origin !== 'string' || origin.length === 0) return false
  try {
    const parsed = new URL(origin)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    const host = req.get('host')
    if (!host) return false
    return parsed.host.toLowerCase() === host.toLowerCase()
  } catch {
    return false
  }
}

/** Resolve a plugin by id, answering 404 when it is unknown. */
function findPluginOr404(host: PluginHost, id: string, res: ExpressResponse) {
  const record = host.getPlugins().find((plugin) => plugin.id === id)
  if (!record) {
    res.status(404).json({ error: serverT({ en: 'Plugin not found', fr: 'Plugin introuvable' }) })
    return null
  }
  return record
}

interface Logger {
  debug: (message: string, context?: Record<string, unknown>) => void
  info: (message: string, context?: Record<string, unknown>) => void
  warn: (message: string, context?: Record<string, unknown>) => void
  error: (message: string, context?: Record<string, unknown>) => void
}

export interface PluginRoutesOptions {
  config: Config
  logger: Logger
  host?: PluginHost
}

const ID_PATTERN = /^[a-zA-Z0-9_@/.-]+$/

function pluginId(req: { params: Record<string, string | string[]> }): string {
  const raw = req.params['id']
  return typeof raw === 'string' ? raw : ''
}

function requireValidId(id: string, res: { status: (code: number) => { json: (body: unknown) => void } }): boolean {
  if (!ID_PATTERN.test(id) || id.split('/').includes('..')) {
    res.status(400).json({ error: serverT({ en: 'Invalid plugin name', fr: 'Nom de plugin invalide' }) })
    return false
  }
  return true
}

interface RouteResponse {
  json: (body: unknown) => void
  status: (code: number) => { json: (body: unknown) => void }
}

async function runForPluginId(
  req: { params: Record<string, string | string[]> },
  res: RouteResponse,
  handler: (id: string) => Promise<unknown>,
): Promise<void> {
  const id = pluginId(req)
  if (!requireValidId(id, res)) return
  try {
    res.json(await handler(id))
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : String(error) })
  }
}

export function createPluginRoutes(options: PluginRoutesOptions): Router {
  const router = Router()
  const { config, logger } = options
  const host =
    options.host ??
    new PluginHost({
      configDirectory: getGlobalConfigDir(config.mode ?? 'production'),
      mode: config.mode === 'development' ? 'development' : 'production',
      logger,
    })

  let registryCache: { data: unknown; ts: number } | null = null

  router.get('/registry', async (_req, res) => {
    try {
      const now = Date.now()
      if (registryCache && now - registryCache.ts < 300_000) {
        return res.json({ plugins: registryCache.data })
      }
      const moduleDir = dirname(fileURLToPath(import.meta.url))
      let registryPath = resolve(moduleDir, '../plugins-registry.json')
      if (!existsSync(registryPath)) {
        registryPath = resolve(moduleDir, '../../../plugins-registry.json')
      }
      const data = JSON.parse(await readFile(registryPath, 'utf8'))
      registryCache = { data, ts: now }
      res.json({ plugins: data })
    } catch (err) {
      logger.error('Failed to load plugin registry', { error: String(err) })
      res.json({ plugins: [] })
    }
  })

  router.get('/list', (_req, res) => {
    res.json({ plugins: host.getPlugins(), contributions: host.getUiContributions() })
  })

  router.get('/ui', (_req, res) => {
    res.json({ contributions: host.getUiContributions() })
  })

  router.get('/diagnostics', (_req, res) => {
    res.json({ diagnostics: host.getDiagnostics() })
  })

  router.get('/tools', (_req, res) => {
    res.json({ tools: host.getPluginTools() })
  })

  router.post('/check-updates', async (_req, res) => {
    try {
      const updates = await host.checkUpdates()
      res.json({ success: true, updates })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      res.status(500).json({ success: false, error: message })
    }
  })

  router.post('/install', async (req, res) => {
    const body = req.body as { githubUrl?: unknown; npm?: unknown; path?: unknown }
    try {
      if (typeof body.githubUrl === 'string') {
        if (!body.githubUrl) {
          return res.status(400).json({ error: serverT({ en: 'githubUrl is required', fr: 'githubUrl est requis' }) })
        }
        try {
          parseGithubUrl(body.githubUrl)
        } catch (error) {
          return res.status(400).json({ error: error instanceof Error ? error.message : String(error) })
        }
        const diagnostic = await host.installFromGithub(body.githubUrl)
        return res.json({ success: true, plugin: diagnostic })
      }
      if (typeof body.npm === 'string' && body.npm) {
        const diagnostic = await host.installFromNpm(body.npm)
        return res.json({ success: true, plugin: diagnostic })
      }
      if (typeof body.path === 'string' && body.path) {
        const diagnostic = await host.installFromPath(body.path)
        return res.json({ success: true, plugin: diagnostic })
      }
      return res.status(400).json({ error: serverT({ en: 'githubUrl is required', fr: 'githubUrl est requis' }) })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      logger.error('Plugin install failed', { error: message })
      return res.status(500).json({ error: message })
    }
  })

  router.get('/open-folder', async (_req, res) => {
    await openFolderRoute(join(getGlobalConfigDir(config.mode ?? 'production'), 'plugins'), res)
  })

  router.get('/:id/open-folder', async (req, res) => {
    const id = pluginId(req)
    if (!requireValidId(id, res)) return
    const pluginsDir = join(getGlobalConfigDir(config.mode ?? 'production'), 'plugins')
    if (!isInsidePluginsDir(pluginsDir, id)) {
      return res.status(400).json({ error: serverT({ en: 'Invalid plugin name', fr: 'Nom de plugin invalide' }) })
    }
    await openFolderRoute(join(pluginsDir, id), res)
  })

  router.post('/:id/enable', (req, res) => {
    void runForPluginId(req, res, async (id) => {
      await host.enable(id)
      return { success: true, plugins: host.getPlugins() }
    })
  })

  router.post('/:id/disable', (req, res) => {
    void runForPluginId(req, res, async (id) => {
      await host.disable(id)
      return { success: true, plugins: host.getPlugins() }
    })
  })

  router.post('/:id/uninstall', (req, res) => {
    void runForPluginId(req, res, async (id) => {
      await host.uninstall(id)
      return { success: true, plugins: host.getPlugins() }
    })
  })

  router.post('/:id/reinstall', (req, res) => {
    void runForPluginId(req, res, async (id) => {
      const diagnostic = await host.reinstall(id)
      return { success: true, plugin: diagnostic, plugins: host.getPlugins() }
    })
  })

  router.get('/:id/settings', (req, res) => {
    const id = pluginId(req)
    if (!requireValidId(id, res)) return
    const scope = req.query['scope'] === 'project' ? 'project' : 'global'
    const projectId = typeof req.query['projectId'] === 'string' ? req.query['projectId'] : undefined
    const schema = host.getSettingsSchema(id)
    if (!schema) {
      return res
        .status(404)
        .json({ error: serverT({ en: 'Plugin has no settings', fr: 'Le plugin n’a pas de paramètres' }) })
    }
    const view = host.getSettingsView(id, scope, projectId)
    res.json({ schema, values: view.values, secretsSet: view.secretsSet })
  })

  router.put('/:id/settings', (req, res) => {
    const id = pluginId(req)
    if (!requireValidId(id, res)) return
    const body = req.body as {
      values?: Record<string, unknown>
      scope?: 'global' | 'project'
      projectId?: string
    }
    if (!body.values || typeof body.values !== 'object') {
      return res.status(400).json({ error: serverT({ en: 'values is required', fr: 'values est requis' }) })
    }
    const result = host.updateSettings(id, body.values, body.scope ?? 'global', body.projectId)
    if (result.errors.length > 0) return res.status(400).json({ error: result.errors.join('; ') })
    const view = host.getSettingsView(id, body.scope ?? 'global', body.projectId)
    res.json({ success: true, values: view.values, secretsSet: view.secretsSet })
  })

  router.post('/:id/rpc/:method', async (req, res) => {
    const id = pluginId(req)
    if (!requireValidId(id, res)) return
    const method = req.params['method'] as string
    const body = (req.body ?? {}) as {
      params?: Record<string, unknown>
      sessionId?: string
      workdir?: string
      projectId?: string
    }
    try {
      const result = await host.invokeRpc(id, method, body.params ?? {}, {
        sessionId: body.sessionId ?? '',
        workdir: body.workdir ?? process.cwd(),
        ...(body.projectId ? { projectId: body.projectId } : {}),
      })
      res.json({ result })
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : String(error) })
    }
  })

  router.post('/:id/proxy-session', async (req, res) => {
    const id = pluginId(req)
    if (!requireValidId(id, res)) return
    const record = findPluginOr404(host, id, res)
    if (!record) return
    const policy = resolveProxyPolicy(host.getUiContributions().panels, id)
    if (policy.apiPrefixes.length === 0 && policy.hostPatterns.length === 0 && !policy.sameOriginWrites) {
      return res.status(404).json({
        error: serverT({ en: 'Plugin has no relayed panel', fr: 'Le plugin n’a aucun panneau relayé' }),
      })
    }
    if (!hasAllowedWriteOrigin(req)) {
      return res.status(403).json({
        error: serverT({ en: 'Cross-origin write refused', fr: 'Écriture cross-origin refusée' }),
      })
    }
    const token = await currentPanelToken(id)
    if (!token) {
      // Local mode (no password): the panel proxy needs no credential.
      res.json({ ok: true, required: false })
      return
    }
    res.setHeader('Set-Cookie', buildPluginProxyCookie(token, id, isSecureRequest(req)))
    res.json({ ok: true, required: true })
  })

  router.all(['/:id/proxy', '/:id/proxy/o/:originKey', '/:id/proxy/o/:originKey/*targetPath'], async (req, res) => {
    const id = pluginId(req)
    if (!requireValidId(id, res)) return

    const originKey = req.params['originKey']
    const isPathRelay = originKey !== undefined
    let targetUrl: string | undefined
    if (isPathRelay) {
      const origin = parseProxyOriginKey(Array.isArray(originKey) ? originKey[0] : originKey)
      if (!origin) {
        return res.status(400).json({ error: serverT({ en: 'Invalid target URL', fr: 'URL cible invalide' }) })
      }
      const rawPath = req.params['targetPath']
      const segments = Array.isArray(rawPath) ? rawPath : typeof rawPath === 'string' ? [rawPath] : []
      const queryIndex = req.originalUrl.indexOf('?')
      const search = queryIndex === -1 ? '' : req.originalUrl.slice(queryIndex)
      const rebuilt = new URL(origin.origin)
      rebuilt.pathname = `/${segments.join('/')}`
      rebuilt.search = search
      if (rebuilt.origin !== origin.origin) {
        return res.status(400).json({ error: serverT({ en: 'Invalid target URL', fr: 'URL cible invalide' }) })
      }
      targetUrl = rebuilt.href
    } else {
      targetUrl = req.query['url'] as string | undefined
      const rawUrlIdx = req.originalUrl.indexOf('url=')
      if (rawUrlIdx !== -1) {
        const rawParam = req.originalUrl.slice(rawUrlIdx + 4)
        try {
          targetUrl = decodeURIComponent(rawParam)
        } catch {
          targetUrl = req.query['url'] as string | undefined
        }
      }
    }

    if (!targetUrl || (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://'))) {
      return res.status(400).json({ error: serverT({ en: 'Invalid target URL', fr: 'URL cible invalide' }) })
    }

    let parsed: URL
    try {
      parsed = new URL(targetUrl)
    } catch {
      return res.status(400).json({ error: serverT({ en: 'Invalid target URL', fr: 'URL cible invalide' }) })
    }
    if (
      parsed.hostname !== 'localhost' &&
      parsed.hostname !== '127.0.0.1' &&
      parsed.hostname !== '::1' &&
      !parsed.hostname.endsWith('.localhost')
    ) {
      return res.status(403).json({
        error: serverT({
          en: 'Only loopback URLs can be proxied',
          fr: 'Seules les URLs locales peuvent être relayées',
        }),
      })
    }

    // Before any write, the caller must prove a same-origin request (its
    // Origin must be this OpenFox origin) in addition to the session checked
    // by the API auth middleware.
    if (!SAFE_PROXY_METHODS.has(req.method) && !hasAllowedWriteOrigin(req)) {
      return res.status(403).json({
        error: serverT({ en: 'Cross-origin write refused', fr: 'Écriture cross-origin refusée' }),
      })
    }

    const policy = resolveProxyPolicy(host.getUiContributions().panels, id)

    const forwardHeaders: Record<string, string> = {
      Accept: req.headers['accept'] ?? '*/*',
    }
    if (req.headers['content-type']) {
      forwardHeaders['Content-Type'] = req.headers['content-type']
    }
    if (policy.sameOriginWrites) {
      // The page runs on the OpenFox origin; an upstream that only accepts writes
      // from its own origin needs its own origin here. No upstream credential is added.
      forwardHeaders['Origin'] = parsed.origin
    }

    const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && req.body
    const body = hasBody ? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body)) : undefined

    const controller = new AbortController()
    const headerTimer = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS)
    res.on('close', () => {
      if (!res.writableFinished) controller.abort()
    })

    let response: Response
    try {
      response = await fetch(parsed.href, {
        method: req.method,
        headers: forwardHeaders,
        signal: controller.signal,
        ...(body !== undefined ? { body } : {}),
      })
    } catch (error) {
      const fallback = await fetchNamedHost(parsed, {
        method: req.method,
        headers: forwardHeaders,
        signal: controller.signal,
        ...(body !== undefined ? { body } : {}),
      }).catch(() => null)
      if (!fallback) {
        clearTimeout(headerTimer)
        return res.status(502).json({
          error: `Failed to connect to ${targetUrl}: ${error instanceof Error ? error.message : String(error)}`,
        })
      }
      response = fallback
    }
    clearTimeout(headerTimer)

    const contentType = response.headers.get('content-type') ?? 'text/html'
    res.status(response.status)
    res.setHeader('Content-Type', contentType)
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = response.headers.get(name)
      if (value) res.setHeader(name, value)
    }
    res.removeHeader('X-Frame-Options')
    res.removeHeader('Content-Security-Policy')

    if (NULL_BODY_STATUSES.has(response.status)) {
      res.end()
      return
    }

    if (contentType.includes('text/event-stream')) {
      // A live stream must reach the browser as it arrives: no body timeout, no buffering.
      res.flushHeaders()
      const stream = response.body as AsyncIterable<Uint8Array> | null
      if (stream) {
        try {
          for await (const chunk of stream) {
            if (res.writableEnded) break
            res.write(Buffer.from(chunk))
          }
        } catch {
          // Client went away or upstream closed: end the response quietly.
        }
      }
      if (!res.writableEnded) res.end()
      return
    }

    const bodyTimer = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS)
    try {
      const context: ProxyRewriteContext = {
        pluginId: id,
        origin: parsed.origin,
        pageOrigin: `${req.protocol}://${req.get('host') ?? ''}`,
        policy,
      }
      const hasRelayPolicy = policy.apiPrefixes.length > 0 || policy.hostPatterns.length > 0 || policy.sameOriginWrites
      if (contentType.includes('text/html')) {
        const html = await response.text()
        let rewritten = rewriteProxiedHtml(html, context)
        const interceptScript = buildProxyInterceptScript(context)
        if (rewritten.includes('<head')) {
          rewritten = rewritten.replace(/<head[^>]*>/i, `$&${interceptScript}`)
        } else {
          rewritten = interceptScript + rewritten
        }
        res.send(rewritten)
      } else if (hasRelayPolicy && (contentType.includes('application/json') || contentType.includes('+json'))) {
        // JSON payloads carry absolute upstream URLs (e.g. the boot object's
        // `page`): relay them so the page computes the OpenFox origin for its
        // frames and postMessage checks.
        const text = await response.text()
        res.send(rewriteProxiedJsonText(text, context) ?? text)
      } else {
        const buffer = await response.arrayBuffer()
        res.send(Buffer.from(buffer))
      }
    } catch (error) {
      if (!res.headersSent) {
        res.status(502).json({
          error: `Failed to read from ${targetUrl}: ${error instanceof Error ? error.message : String(error)}`,
        })
      } else if (!res.writableEnded) {
        res.end()
      }
    } finally {
      clearTimeout(bodyTimer)
    }
  })

  router.get('/:id/assets/*assetPath', async (req, res) => {
    const id = pluginId(req)
    if (!requireValidId(id, res)) return
    const record = findPluginOr404(host, id, res)
    if (!record) return
    const rawPath = req.params['assetPath']
    const assetPath = Array.isArray(rawPath) ? rawPath.join('/') : (rawPath ?? '')
    const registered = host.registry.getAssets(id)
    if (!registered.includes(assetPath)) {
      return res.status(404).json({ error: serverT({ en: 'Asset not found', fr: 'Ressource introuvable' }) })
    }
    const absolute = normalize(join(record.source, assetPath))
    if (!absolute.startsWith(normalize(record.source))) {
      return res.status(400).json({ error: serverT({ en: 'Invalid asset path', fr: 'Chemin de ressource invalide' }) })
    }
    try {
      const content = await readFile(absolute)
      res.setHeader('Content-Type', contentTypeFor(assetPath))
      res.send(content)
    } catch {
      res.status(404).json({ error: serverT({ en: 'Asset not found', fr: 'Ressource introuvable' }) })
    }
  })

  return router
}

interface NamedHostRequest {
  method: string
  headers: Record<string, string>
  body?: string
  signal: AbortSignal
}

function isLoopbackTarget(url: URL): boolean {
  return (
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname === '::1' ||
    url.hostname.endsWith('.localhost')
  )
}

/**
 * Reach a `*.localhost` name on this machine when the resolver does not answer
 * it: connect to a loopback address and keep the name in the `Host` header,
 * which is what such a service routes on. Redirects are followed under the same
 * loopback-only rule; a redirect to anything else is refused.
 */
async function fetchNamedHost(
  target: URL,
  init: NamedHostRequest,
  redirectsLeft = MAX_PROXY_REDIRECTS,
): Promise<Response> {
  if (target.protocol !== 'http:' || !target.hostname.endsWith('.localhost')) {
    throw new Error(`No loopback fallback for ${target.href}`)
  }
  let lastError: unknown
  for (const address of ['127.0.0.1', '::1']) {
    try {
      return await requestLoopback(target, address, init, redirectsLeft)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

function requestLoopback(
  target: URL,
  address: string,
  init: NamedHostRequest,
  redirectsLeft: number,
): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    const request = httpRequest(
      {
        host: address,
        port: target.port === '' ? 80 : Number(target.port),
        method: init.method,
        path: `${target.pathname}${target.search}`,
        headers: { ...init.headers, host: target.host },
        signal: init.signal,
      },
      (upstream) => {
        const status = upstream.statusCode ?? 502
        const location = upstream.headers.location
        if (status >= 300 && status < 400 && typeof location === 'string' && redirectsLeft > 0) {
          upstream.resume()
          let next: URL
          try {
            next = new URL(location, target.href)
          } catch {
            reject(new Error(`Invalid redirect from ${target.href}`))
            return
          }
          if (next.protocol !== 'http:' || !isLoopbackTarget(next)) {
            reject(new Error(`Refusing redirect to ${next.href}`))
            return
          }
          const keepsMethod = status === 307 || status === 308
          void fetchNamedHost(
            next,
            {
              method: keepsMethod ? init.method : 'GET',
              headers: init.headers,
              signal: init.signal,
              ...(keepsMethod && init.body !== undefined ? { body: init.body } : {}),
            },
            redirectsLeft - 1,
          ).then(resolve, reject)
          return
        }
        const headers = new Headers()
        for (const [key, value] of Object.entries(upstream.headers)) {
          if (Array.isArray(value)) {
            for (const entry of value) headers.append(key, entry)
          } else if (typeof value === 'string') {
            headers.set(key, value)
          }
        }
        const body = NULL_BODY_STATUSES.has(status) ? null : (Readable.toWeb(upstream) as ReadableStream)
        resolve(new Response(body, { status, headers }))
      },
    )
    request.on('error', reject)
    if (init.body !== undefined) request.write(init.body)
    request.end()
  })
}

async function openFolderRoute(
  dir: string,
  res: {
    json: (data: unknown) => void
    status: (code: number) => { json: (data: unknown) => void }
  },
): Promise<void> {
  try {
    await openFolder(dir)
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : serverT({ en: 'Failed to open folder', fr: 'Échec de l’ouverture du dossier' }),
    })
  }
}

function isInsidePluginsDir(pluginsDir: string, id: string): boolean {
  const target = resolve(join(pluginsDir, id))
  return target === pluginsDir || target.startsWith(`${pluginsDir}${sep}`)
}

function contentTypeFor(path: string): string {
  if (path.endsWith('.css')) return 'text/css'
  if (path.endsWith('.js')) return 'text/javascript'
  if (path.endsWith('.json')) return 'application/json'
  if (path.endsWith('.svg')) return 'image/svg+xml'
  if (path.endsWith('.png')) return 'image/png'
  if (path.endsWith('.html')) return 'text/html'
  return 'text/plain'
}
