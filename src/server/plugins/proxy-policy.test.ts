import { describe, expect, it } from 'vitest'
import vm from 'node:vm'
import type { PluginUiPanel } from '../../shared/plugin.js'
import {
  buildProxyInterceptScript,
  resolveProxyPolicy,
  rewriteProxiedHtml,
  rewriteProxiedJsonText,
  rewriteProxiedUrl,
  sanitizeProxyPolicy,
  type ProxyRewriteContext,
} from './proxy-policy.js'

const PAGE_ORIGIN = 'http://panel.example:10369'
const UPSTREAM = 'http://127.0.0.1:4800'

function context(overrides: Partial<ProxyRewriteContext> = {}): ProxyRewriteContext {
  return {
    pluginId: 'openfox-open-artifacts',
    origin: UPSTREAM,
    pageOrigin: PAGE_ORIGIN,
    policy: sanitizeProxyPolicy({
      apiPrefixes: ['/api/open-artifacts.'],
      hostPatterns: ['*.type.localhost', '*.frame.localhost'],
      sameOriginWrites: true,
    }),
    ...overrides,
  }
}

function proxyHref(target: string, pluginId = 'openfox-open-artifacts'): string {
  const url = new URL(target)
  return `/api/plugins/${encodeURIComponent(pluginId)}/proxy/o/${encodeURIComponent(url.origin)}${url.pathname}${url.search}${url.hash}`
}

/** The injected script builds the same path against the page origin at runtime. */
function scriptProxyHref(target: string, pluginId = 'openfox-open-artifacts'): string {
  return `${PAGE_ORIGIN}${proxyHref(target, pluginId)}`
}

describe('sanitizeProxyPolicy', () => {
  it('keeps a declared /api/ namespace and loopback host patterns', () => {
    const policy = sanitizeProxyPolicy({
      apiPrefixes: ['/api/open-artifacts.'],
      hostPatterns: ['*.type.localhost', '127.0.0.1'],
      sameOriginWrites: true,
    })
    expect(policy).toEqual({
      apiPrefixes: ['/api/open-artifacts.'],
      hostPatterns: ['*.type.localhost', '127.0.0.1'],
      sameOriginWrites: true,
    })
  })

  it('drops anything that is not an /api/ namespace or a loopback name', () => {
    const policy = sanitizeProxyPolicy({
      apiPrefixes: ['/api/open-artifacts.', '/', '/api/x?y=1', '/api/../secret', 'https://evil.example/api', '/api/'],
      hostPatterns: [
        '*.type.localhost',
        'evil.example.com',
        '*.localhost',
        '*.*.type.localhost',
        '*.type.localhost.evil',
      ],
      sameOriginWrites: false,
    })
    expect(policy.apiPrefixes).toEqual(['/api/open-artifacts.'])
    expect(policy.hostPatterns).toEqual(['*.type.localhost'])
    expect(policy.sameOriginWrites).toBe(false)
  })

  it('returns the empty policy for a missing or malformed declaration', () => {
    expect(sanitizeProxyPolicy(undefined)).toEqual({ apiPrefixes: [], hostPatterns: [], sameOriginWrites: false })
    expect(sanitizeProxyPolicy('nope')).toEqual({ apiPrefixes: [], hostPatterns: [], sameOriginWrites: false })
  })
})

describe('resolveProxyPolicy', () => {
  const panels: PluginUiPanel[] = [
    {
      id: 'artifact-viewer',
      pluginId: 'openfox-open-artifacts',
      title: { en: 'Viewer', fr: 'Visionneuse' },
      kind: 'iframe',
      proxy: { apiPrefixes: ['/api/open-artifacts.'], hostPatterns: ['*.type.localhost'], sameOriginWrites: true },
    },
    {
      id: 'other-plugin-panel',
      pluginId: 'other-plugin',
      title: { en: 'Other', fr: 'Autre' },
      kind: 'iframe',
      proxy: { apiPrefixes: ['/api/other.'], hostPatterns: ['*.other.localhost'], sameOriginWrites: true },
    },
    {
      id: 'declarative',
      pluginId: 'openfox-open-artifacts',
      title: { en: 'Library', fr: 'Bibliothèque' },
      kind: 'declarative',
      proxy: { apiPrefixes: ['/api/ignored.'] },
    },
  ]

  it('merges only the iframe panels of the requested plugin', () => {
    expect(resolveProxyPolicy(panels, 'openfox-open-artifacts')).toEqual({
      apiPrefixes: ['/api/open-artifacts.'],
      hostPatterns: ['*.type.localhost'],
      sameOriginWrites: true,
    })
  })

  it('leaves a plugin without a declaration untouched', () => {
    expect(resolveProxyPolicy(panels, 'unknown-plugin')).toEqual({
      apiPrefixes: [],
      hostPatterns: [],
      sameOriginWrites: false,
    })
    expect(resolveProxyPolicy(undefined, 'openfox-open-artifacts')).toEqual({
      apiPrefixes: [],
      hostPatterns: [],
      sameOriginWrites: false,
    })
  })
})

describe('rewriteProxiedUrl', () => {
  const ctx = context()

  it('relays the declared upstream API namespace, relative and absolute', () => {
    expect(rewriteProxiedUrl('/api/open-artifacts.grants.list?id=art_1', ctx)).toBe(
      proxyHref(`${UPSTREAM}/api/open-artifacts.grants.list?id=art_1`),
    )
    expect(rewriteProxiedUrl(`${PAGE_ORIGIN}/api/open-artifacts.artifacts.boot?id=art_1`, ctx)).toBe(
      proxyHref(`${UPSTREAM}/api/open-artifacts.artifacts.boot?id=art_1`),
    )
  })

  it('leaves every other OpenFox call exactly where the page pointed it', () => {
    for (const url of [
      '/api/plugins/openfox-open-artifacts/rpc/boot',
      '/api/plugins/openfox-open-artifacts/proxy?url=http%3A%2F%2F127.0.0.1%3A4800%2Fa%2Fart_1',
      '/api/sessions',
      '/api/settings/whitelist',
      `${PAGE_ORIGIN}/api/plugins/openfox-open-artifacts/rpc/boot`,
      `${PAGE_ORIGIN}/api/sessions`,
    ]) {
      expect(rewriteProxiedUrl(url, ctx)).toBe(url)
    }
  })

  it('relays nested resources of the proxied origin and of the declared names', () => {
    expect(rewriteProxiedUrl('/a/art_1', ctx)).toBe(proxyHref(`${UPSTREAM}/a/art_1`))
    expect(rewriteProxiedUrl('/_open-artifacts/shell/assets/index.js?v=2', ctx)).toBe(
      proxyHref(`${UPSTREAM}/_open-artifacts/shell/assets/index.js?v=2`),
    )
    expect(rewriteProxiedUrl(`${UPSTREAM}/api/open-artifacts.artifacts.thumbnail.view?id=art_1`, ctx)).toBe(
      proxyHref(`${UPSTREAM}/api/open-artifacts.artifacts.thumbnail.view?id=art_1`),
    )
    expect(rewriteProxiedUrl('http://design.type.localhost:4800/design/art_1/index.html?shell=x', ctx)).toBe(
      proxyHref('http://design.type.localhost:4800/design/art_1/index.html?shell=x'),
    )
    expect(rewriteProxiedUrl('//art_1.frame.localhost:4800/art_1/index.html', ctx)).toBe(
      proxyHref('http://art_1.frame.localhost:4800/art_1/index.html'),
    )
  })

  it('refuses names and ports the plugin did not declare', () => {
    for (const url of [
      'http://design.type.localhost:4801/design/art_1',
      'http://evil.type.localhost.evil:4800/x',
      'http://127.0.0.1:9200/_cluster/health',
      'http://192.0.2.10:4800/x',
      'https://design.type.localhost:4800/x',
      'data:text/html,<b>x</b>',
      'mailto:someone@example.com',
    ]) {
      expect(rewriteProxiedUrl(url, ctx)).toBe(url)
    }
  })

  it('keeps the historical behaviour when the plugin declares nothing', () => {
    const plain = context({ policy: sanitizeProxyPolicy(undefined) })
    expect(rewriteProxiedUrl('/api/open-artifacts.grants.list?id=art_1', plain)).toBe(
      '/api/open-artifacts.grants.list?id=art_1',
    )
    expect(rewriteProxiedUrl('/a/art_1', plain)).toBe(proxyHref(`${UPSTREAM}/a/art_1`))
    expect(rewriteProxiedUrl('http://design.type.localhost:4800/design/art_1', plain)).toBe(
      'http://design.type.localhost:4800/design/art_1',
    )
  })
})

describe('rewriteProxiedHtml', () => {
  it('rewrites the attributes the policy covers and nothing else', () => {
    const html = [
      '<html><head>',
      '<link rel="stylesheet" href="/_open-artifacts/shell/assets/index.css">',
      '<script src="/api/open-artifacts.artifacts.thumbnail.view?id=art_1"></script>',
      '<script src="/api/plugins/openfox-open-artifacts/assets/panel.js"></script>',
      '<img data-src="/api/open-artifacts.x" src="http://design.type.localhost:4800/design/art_1/hero.png">',
      '<a href="http://127.0.0.1:9200/">other service</a>',
      '</head><body>ok</body></html>',
    ].join('\n')
    const rewritten = rewriteProxiedHtml(html, context())
    expect(rewritten).toContain(`href="${proxyHref(`${UPSTREAM}/_open-artifacts/shell/assets/index.css`)}"`)
    expect(rewritten).toContain(
      `src="${proxyHref(`${UPSTREAM}/api/open-artifacts.artifacts.thumbnail.view?id=art_1`)}"`,
    )
    expect(rewritten).toContain('<script src="/api/plugins/openfox-open-artifacts/assets/panel.js"></script>')
    expect(rewritten).toContain('data-src="/api/open-artifacts.x"')
    expect(rewritten).toContain(`src="${proxyHref('http://design.type.localhost:4800/design/art_1/hero.png')}"`)
    expect(rewritten).toContain('<a href="http://127.0.0.1:9200/">other service</a>')
  })
})

interface InterceptCalls {
  fetch: Array<{ input: unknown; init?: unknown }>
  xhr: unknown[][]
  eventSources: Array<[string, unknown]>
}

interface InterceptHarness {
  calls: InterceptCalls
  window: Record<string, unknown>
  xmlHttpRequest: { prototype: { open: (...args: unknown[]) => unknown } }
}

function runInterceptScript(script: string, pageOrigin = PAGE_ORIGIN): InterceptHarness {
  const calls: InterceptCalls = { fetch: [], xhr: [], eventSources: [] }
  class FakeEventSource {
    constructor(
      public url: string,
      public init?: unknown,
    ) {
      calls.eventSources.push([url, init])
    }
  }
  const window: Record<string, unknown> = {
    location: { origin: pageOrigin, href: `${pageOrigin}/api/plugins/openfox-open-artifacts/proxy?url=x` },
    fetch: (input: unknown, init?: unknown) => {
      calls.fetch.push({ input, init })
      return Promise.resolve(new Response('ok'))
    },
    EventSource: FakeEventSource,
  }
  const xmlHttpRequest = {
    prototype: {
      open: (...args: unknown[]) => {
        calls.xhr.push(args)
        return 'opened'
      },
    },
  }
  const context = vm.createContext({
    window,
    XMLHttpRequest: xmlHttpRequest,
    URL,
    Request,
    Response,
  })
  vm.runInContext(script.replace(/^<script>/, '').replace(/<\/script>$/, ''), context)
  return { calls, window, xmlHttpRequest }
}

describe('buildProxyInterceptScript', () => {
  const script = buildProxyInterceptScript(context())

  it('relays the declared upstream API namespace through fetch, XHR and EventSource', () => {
    const { calls, window, xmlHttpRequest } = runInterceptScript(script)
    const patchedFetch = window['fetch'] as (input: unknown, init?: unknown) => Promise<unknown>
    void patchedFetch('/api/open-artifacts.grants.list?id=art_1')
    void patchedFetch(`${PAGE_ORIGIN}/api/open-artifacts.artifacts.boot?id=art_1`, { method: 'POST' })
    expect(calls.fetch[0]?.input).toBe(scriptProxyHref(`${UPSTREAM}/api/open-artifacts.grants.list?id=art_1`))
    expect(calls.fetch[1]?.input).toBe(scriptProxyHref(`${UPSTREAM}/api/open-artifacts.artifacts.boot?id=art_1`))

    xmlHttpRequest.prototype.open.call({}, 'GET', '/api/open-artifacts.grants.list?id=art_1')
    expect(calls.xhr[0]?.[1]).toBe(scriptProxyHref(`${UPSTREAM}/api/open-artifacts.grants.list?id=art_1`))

    const EventSourceCtor = window['EventSource'] as new (url: string, init?: unknown) => unknown
    new EventSourceCtor('/api/open-artifacts.events?client=panel', { withCredentials: true })
    expect(calls.eventSources[0]?.[0]).toBe(scriptProxyHref(`${UPSTREAM}/api/open-artifacts.events?client=panel`))
  })

  it('relays the boot editor URL of a declared name', () => {
    const { calls, window } = runInterceptScript(script)
    const patchedFetch = window['fetch'] as (input: unknown, init?: unknown) => Promise<unknown>
    void patchedFetch('http://design.type.localhost:4800/design/art_1/index.html?shell=x')
    expect(calls.fetch[0]?.input).toBe(
      scriptProxyHref('http://design.type.localhost:4800/design/art_1/index.html?shell=x'),
    )
  })

  it('leaves OpenFox calls and undeclared origins alone', () => {
    const { calls, window } = runInterceptScript(script)
    const patchedFetch = window['fetch'] as (input: unknown, init?: unknown) => Promise<unknown>
    void patchedFetch('/api/plugins/openfox-open-artifacts/rpc/boot', { method: 'POST' })
    void patchedFetch('/api/sessions')
    void patchedFetch('http://127.0.0.1:9200/_cluster/health')
    expect(calls.fetch.map((call) => call.input)).toEqual([
      '/api/plugins/openfox-open-artifacts/rpc/boot',
      '/api/sessions',
      'http://127.0.0.1:9200/_cluster/health',
    ])
  })

  it('relays nothing extra when the plugin declares nothing', () => {
    const plain = buildProxyInterceptScript(context({ policy: sanitizeProxyPolicy(undefined) }))
    const { calls, window } = runInterceptScript(plain)
    const patchedFetch = window['fetch'] as (input: unknown, init?: unknown) => Promise<unknown>
    void patchedFetch('/api/open-artifacts.grants.list?id=art_1')
    void patchedFetch('/a/art_1')
    expect(calls.fetch[0]?.input).toBe('/api/open-artifacts.grants.list?id=art_1')
    expect(calls.fetch[1]?.input).toBe(scriptProxyHref(`${UPSTREAM}/a/art_1`))
  })

  it('rewrites a dynamically-created iframe URL and leaves an already-relayed URL unchanged', () => {
    class FakeElement {
      tagName = 'DIV'
      attributes: Record<string, string> = {}
      setAttribute(name: string, value: unknown) {
        this.attributes[name] = String(value)
      }
      getAttribute(name: string) {
        return this.attributes[name] ?? null
      }
    }
    class FakeIframe extends FakeElement {
      tagName = 'IFRAME'
      _src = ''
      get src() {
        return this._src
      }
      set src(value: string) {
        this._src = String(value)
        this.attributes['src'] = this._src
      }
    }
    const window: Record<string, unknown> = {
      location: { origin: PAGE_ORIGIN, href: `${PAGE_ORIGIN}/` },
      HTMLIFrameElement: FakeIframe,
    }
    const context = vm.createContext({
      window,
      Element: FakeElement,
      URL,
      Request,
      Response,
      EventSource: class {},
      XMLHttpRequest: { prototype: { open: () => undefined } },
    })
    vm.runInContext(script.replace(/^<script>/, '').replace(/<\/script>$/, ''), context)

    const iframe = new FakeIframe()
    const bootUrl =
      'http://design.type.localhost:4800/design/art_1/?open_artifacts_shell=http%3A%2F%2Fpanel.example%3A10369&open_artifacts_id=art_1'
    iframe.src = bootUrl
    expect(iframe.src).toBe(scriptProxyHref(bootUrl))
    expect(iframe.attributes['src']).toBe(iframe.src)

    // An already-relayed URL (what the web helper / boot JSON produce) is left as is.
    const relayedSrc = iframe.src
    iframe.src = relayedSrc
    expect(iframe.src).toBe(relayedSrc)

    // setAttribute follows the same rule.
    const other = new FakeIframe()
    other.setAttribute('src', 'http://127.0.0.1:4800/a/art_1')
    expect(other.getAttribute('src')).toBe(scriptProxyHref('http://127.0.0.1:4800/a/art_1'))
  })
})

describe('rewriteProxiedJsonText', () => {
  it('relays absolute upstream and declared-host URLs, leaving paths and other values alone', () => {
    const payload = {
      page: 'http://design.type.localhost:4800/design/art_1/?open_artifacts_shell=http%3A%2F%2F127.0.0.1%3A4800',
      pageUrl: 'http://design.type.localhost:4800/design/art_1/',
      viewUrl: 'http://127.0.0.1:4800/a/art_1',
      root: '/home/user/artifacts/art_1',
      url: 'open-artifacts://artifact/art_1',
      other: 'http://127.0.0.1:9200/health',
      nested: [{ thumb: 'http://127.0.0.1:4800/api/open-artifacts.artifacts.thumbnail.view?id=art_1' }],
    }
    const rewritten = rewriteProxiedJsonText(JSON.stringify(payload), context())
    expect(rewritten).not.toBeNull()
    const out = JSON.parse(rewritten ?? '{}') as typeof payload
    expect(out.page).toBe(
      proxyHref('http://design.type.localhost:4800/design/art_1/?open_artifacts_shell=http%3A%2F%2F127.0.0.1%3A4800'),
    )
    expect(out.pageUrl).toBe(proxyHref('http://design.type.localhost:4800/design/art_1/'))
    expect(out.viewUrl).toBe(proxyHref('http://127.0.0.1:4800/a/art_1'))
    expect(out.root).toBe('/home/user/artifacts/art_1')
    expect(out.url).toBe('open-artifacts://artifact/art_1')
    expect(out.other).toBe('http://127.0.0.1:9200/health')
    expect(out.nested[0]?.thumb).toBe(
      proxyHref('http://127.0.0.1:4800/api/open-artifacts.artifacts.thumbnail.view?id=art_1'),
    )
    expect(rewriteProxiedJsonText('not json', context())).toBeNull()
  })
})
