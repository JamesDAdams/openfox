import type { PluginUiPanel, PluginUiPanelProxyPolicy } from '../../shared/plugin.js'

/**
 * Proxy policy for a plugin's iframe panels.
 *
 * A page served through `/api/plugins/<id>/proxy` runs on the OpenFox origin, so
 * its own relative calls and its absolute calls to other loopback names would
 * reach OpenFox (or the reader's own machine) instead of the loopback service it
 * was loaded from. The policy declares, per plugin, exactly which of those calls
 * must be relayed to the proxied origin — nothing else changes.
 *
 * Every entry is re-validated here: a plugin can only widen the relay to its own
 * API namespace and to loopback names on the proxied origin's scheme and port.
 */
export interface SanitizedProxyPolicy {
  /** Path prefixes (always under `/api/`) served by the proxied origin. */
  apiPrefixes: string[]
  /** Extra loopback host patterns reachable through the proxy, same scheme + port. */
  hostPatterns: string[]
  /** Send `Origin: <proxied origin>` upstream so same-origin-gated writes work. */
  sameOriginWrites: boolean
}

export const EMPTY_PROXY_POLICY: SanitizedProxyPolicy = {
  apiPrefixes: [],
  hostPatterns: [],
  sameOriginWrites: false,
}

/** `/api/<namespace>` — no query, no fragment, no traversal, no wildcard. */
const API_PREFIX_PATTERN = /^\/api\/[A-Za-z0-9][A-Za-z0-9._-]*$/
/** A single wildcard label in front of a `.localhost` suffix (`*.type.localhost`). */
const WILDCARD_HOST_PATTERN = /^\*\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+localhost$/
const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

const MAX_ENTRIES = 16
const MAX_ENTRY_LENGTH = 128

function isValidApiPrefix(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_ENTRY_LENGTH && API_PREFIX_PATTERN.test(value)
}

function isValidHostPattern(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_ENTRY_LENGTH) return false
  const lower = value.toLowerCase()
  if (LOOPBACK_HOSTNAMES.has(lower)) return true
  return WILDCARD_HOST_PATTERN.test(lower)
}

/** Drop anything a plugin declared that is not a loopback name or an `/api/` namespace. */
export function sanitizeProxyPolicy(raw: unknown): SanitizedProxyPolicy {
  if (!raw || typeof raw !== 'object') return EMPTY_PROXY_POLICY
  const candidate = raw as PluginUiPanelProxyPolicy
  const apiPrefixes = Array.isArray(candidate.apiPrefixes)
    ? Array.from(new Set(candidate.apiPrefixes.filter(isValidApiPrefix)))
        .sort()
        .slice(0, MAX_ENTRIES)
    : []
  const hostPatterns = Array.isArray(candidate.hostPatterns)
    ? Array.from(new Set(candidate.hostPatterns.filter(isValidHostPattern).map((entry) => entry.toLowerCase())))
        .sort()
        .slice(0, MAX_ENTRIES)
    : []
  return { apiPrefixes, hostPatterns, sameOriginWrites: candidate.sameOriginWrites === true }
}

/** Merge the policies declared by every iframe panel of one plugin. */
export function resolveProxyPolicy(panels: PluginUiPanel[] | undefined, pluginId: string): SanitizedProxyPolicy {
  if (!panels || panels.length === 0) return EMPTY_PROXY_POLICY
  const apiPrefixes = new Set<string>()
  const hostPatterns = new Set<string>()
  let sameOriginWrites = false
  for (const panel of panels) {
    if (panel.pluginId !== pluginId || panel.kind !== 'iframe' || !panel.proxy) continue
    const policy = sanitizeProxyPolicy(panel.proxy)
    for (const prefix of policy.apiPrefixes) apiPrefixes.add(prefix)
    for (const pattern of policy.hostPatterns) hostPatterns.add(pattern)
    sameOriginWrites = sameOriginWrites || policy.sameOriginWrites
  }
  if (apiPrefixes.size === 0 && hostPatterns.size === 0 && !sameOriginWrites) return EMPTY_PROXY_POLICY
  return {
    apiPrefixes: Array.from(apiPrefixes).sort().slice(0, MAX_ENTRIES),
    hostPatterns: Array.from(hostPatterns).sort().slice(0, MAX_ENTRIES),
    sameOriginWrites,
  }
}

export interface ProxyRewriteContext {
  pluginId: string
  /** The proxied origin, e.g. `http://127.0.0.1:4800`. */
  origin: string
  /** The origin the browser sees the page on (OpenFox), e.g. `http://host:10369`. */
  pageOrigin: string
  policy: SanitizedProxyPolicy
}

export function matchesApiPrefix(pathname: string, policy: SanitizedProxyPolicy): boolean {
  return policy.apiPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(prefix))
}

export function isAllowedProxyHostname(hostname: string, policy: SanitizedProxyPolicy): boolean {
  const host = hostname.toLowerCase()
  return policy.hostPatterns.some((pattern) => {
    if (!pattern.startsWith('*.')) return host === pattern
    const suffix = pattern.slice(1)
    if (!host.endsWith(suffix) || host.length === suffix.length) return false
    return !host.slice(0, host.length - suffix.length).includes('.')
  })
}

/**
 * Path-style relay URL for an upstream absolute URL:
 *
 *   /api/plugins/<id>/proxy/o/<encoded origin>/<pathname>?<search>#<hash>
 *
 * The upstream pathname stays in the URL path so resources a relayed page
 * resolves relatively (ES module imports, fetch('./x'), frames, …) land on an
 * equivalent relay URL, and the upstream query string stays the document query
 * string (a frame reads `open_artifacts_shell` & co from location.search).
 */
export function proxyPathForUrl(pluginId: string, target: string): string {
  const url = new URL(target)
  return `/api/plugins/${encodeURIComponent(pluginId)}/proxy/o/${encodeURIComponent(url.origin)}${url.pathname}${url.search}${url.hash}`
}

/** Validate the `:originKey` segment of a path-style relay URL. */
export function parseProxyOriginKey(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username || url.password || url.search || url.hash) return null
    if (url.pathname !== '/' && url.pathname !== '') return null
    if (value !== url.origin) return null
    return new URL(url.origin)
  } catch {
    return null
  }
}

/**
 * Decide what a URL found in a proxied page must become.
 *
 * Unchanged behaviour: the page's own origin and its root-relative paths are
 * relayed; absolute URLs elsewhere and `/api/` calls that the plugin did not
 * declare stay exactly where the page pointed them (OpenFox answers them).
 */
export function rewriteProxiedUrl(url: string, context: ProxyRewriteContext): string {
  if (!url || typeof url !== 'string') return url
  const upstream = new URL(context.origin)
  if (/^(?:https?:)?\/\//i.test(url)) {
    let absolute: URL
    try {
      absolute = new URL(url.startsWith('//') ? `${upstream.protocol}${url}` : url)
    } catch {
      return url
    }
    if (absolute.origin === upstream.origin) return proxyPathForUrl(context.pluginId, absolute.href)
    if (
      absolute.protocol === upstream.protocol &&
      absolute.port === upstream.port &&
      isAllowedProxyHostname(absolute.hostname, context.policy)
    ) {
      return proxyPathForUrl(context.pluginId, absolute.href)
    }
    if (absolute.origin === context.pageOrigin) {
      if (!matchesApiPrefix(absolute.pathname, context.policy)) return url
      return proxyPathForUrl(
        context.pluginId,
        new URL(`${absolute.pathname}${absolute.search}${absolute.hash}`, upstream.origin).href,
      )
    }
    return url
  }
  if (url.startsWith('/api/')) {
    const pathname = url.split(/[?#]/, 1)[0] ?? url
    if (!matchesApiPrefix(pathname, context.policy)) return url
    return proxyPathForUrl(context.pluginId, new URL(url, upstream.origin).href)
  }
  if (url.startsWith('/')) return proxyPathForUrl(context.pluginId, new URL(url, upstream.origin).href)
  return url
}

const ATTRIBUTE_PATTERN = /(\s(?:src|href)\s*=\s*)(["'])([^"']*)\2/gi

/** Apply {@link rewriteProxiedUrl} to every `src`/`href` attribute of an HTML document. */
export function rewriteProxiedHtml(html: string, context: ProxyRewriteContext): string {
  return html.replace(ATTRIBUTE_PATTERN, (match, prefix: string, quote: string, value: string) => {
    const rewritten = rewriteProxiedUrl(value, context)
    if (rewritten === value) return match
    return `${prefix}${quote}${rewritten}${quote}`
  })
}

/**
 * The script injected into every proxied HTML page. It mirrors
 * {@link rewriteProxiedUrl} for `fetch`, `XMLHttpRequest`, `EventSource` and
 * dynamically created frames. The policy constants are embedded, so a page can
 * only reach what the plugin declared.
 */
export function buildProxyInterceptScript(context: ProxyRewriteContext): string {
  return `<script>
(function() {
  var origin = ${JSON.stringify(context.origin)};
  var pluginId = ${JSON.stringify(context.pluginId)};
  var pageOrigin = window.location.origin;
  var apiPrefixes = ${JSON.stringify(context.policy.apiPrefixes)};
  var hostPatterns = ${JSON.stringify(context.policy.hostPatterns)};
  var proxyPathPrefix = '/api/plugins/' + encodeURIComponent(pluginId) + '/proxy';
  var proxyPrefix = window.location.origin + proxyPathPrefix + '/o/';
  function matchesApiPrefix(pathname) {
    for (var i = 0; i < apiPrefixes.length; i++) {
      if (pathname === apiPrefixes[i] || pathname.indexOf(apiPrefixes[i]) === 0) return true;
    }
    return false;
  }
  function allowedHostname(hostname) {
    var host = String(hostname).toLowerCase();
    for (var i = 0; i < hostPatterns.length; i++) {
      var pattern = hostPatterns[i];
      if (pattern.indexOf('*.') !== 0) { if (host === pattern) return true; continue; }
      var suffix = pattern.slice(1);
      if (host.length <= suffix.length || host.slice(host.length - suffix.length) !== suffix) continue;
      if (host.slice(0, host.length - suffix.length).indexOf('.') !== -1) continue;
      return true;
    }
    return false;
  }
  function isOwnProxyPath(pathname) {
    return pathname === proxyPathPrefix || pathname.indexOf(proxyPathPrefix + '/') === 0;
  }
  function proxied(target) {
    var absolute = new URL(target);
    return proxyPrefix + encodeURIComponent(absolute.origin) + absolute.pathname + absolute.search + absolute.hash;
  }
  function rewrite(u) {
    if (!u || typeof u !== 'string') return null;
    var upstream;
    try { upstream = new URL(origin); } catch (e) { return null; }
    if (/^(?:https?:)?\\/\\//i.test(u)) {
      var absolute;
      try { absolute = new URL(u.indexOf('//') === 0 ? upstream.protocol + u : u); } catch (e) { return null; }
      if (absolute.origin === pageOrigin && isOwnProxyPath(absolute.pathname)) return null;
      if (absolute.origin === upstream.origin) return { href: proxied(absolute.href), targetOrigin: upstream.origin };
      if (absolute.protocol === upstream.protocol && absolute.port === upstream.port && allowedHostname(absolute.hostname)) return { href: proxied(absolute.href), targetOrigin: absolute.origin };
      if (absolute.origin === pageOrigin) {
        if (!matchesApiPrefix(absolute.pathname)) return null;
        return { href: proxied(new URL(absolute.pathname + absolute.search + absolute.hash, upstream.origin).href), targetOrigin: upstream.origin };
      }
      return null;
    }
    if (u.indexOf('/api/') === 0) {
      var pathname = u.split(/[?#]/)[0];
      if (isOwnProxyPath(pathname)) return null;
      if (!matchesApiPrefix(pathname)) return null;
      return { href: proxied(new URL(u, upstream.origin).href), targetOrigin: upstream.origin };
    }
    if (u.indexOf('/') === 0) {
      var relPath = u.split(/[?#]/)[0];
      if (isOwnProxyPath(relPath)) return null;
      return { href: proxied(new URL(u, upstream.origin).href), targetOrigin: upstream.origin };
    }
    return null;
  }
  function toProxy(u) {
    if (!u || typeof u !== 'string') return u;
    var rewritten = rewrite(u);
    return rewritten ? rewritten.href : u;
  }
  var _fetch = window.fetch;
  if (typeof _fetch === 'function') {
    window.fetch = function(input, init) {
      if (typeof input === 'string') {
        input = toProxy(input);
      } else if (input && typeof input.url === 'string') {
        input = new Request(toProxy(input.url), input);
      } else if (input instanceof URL) {
        input = toProxy(input.href);
      }
      return _fetch.call(this, input, init);
    };
  }
  var _open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(m, url) {
    var args = Array.prototype.slice.call(arguments, 2);
    return _open.apply(this, [m, typeof url === 'string' ? toProxy(url) : url].concat(args));
  };
  if (typeof window.EventSource === 'function') {
    var NativeEventSource = window.EventSource;
    class ProxiedEventSource extends NativeEventSource {
      constructor(url, init) {
        super(toProxy(String(url)), init);
      }
    }
    window.EventSource = ProxiedEventSource;
  }
  // --- dynamically created frames (e.g. the editor URL boot returns) ---
  function rewriteIframeValue(value) {
    if (typeof value !== 'string' || !value) return value;
    var rewritten = rewrite(value);
    return rewritten ? rewritten.href : value;
  }
  var iframeProto = window.HTMLIFrameElement && window.HTMLIFrameElement.prototype;
  if (iframeProto) {
    var srcDescriptor = Object.getOwnPropertyDescriptor(iframeProto, 'src');
    if (srcDescriptor && srcDescriptor.get && srcDescriptor.set) {
      Object.defineProperty(iframeProto, 'src', {
        configurable: true,
        enumerable: srcDescriptor.enumerable,
        get: function() { return srcDescriptor.get.call(this); },
        set: function(value) { return srcDescriptor.set.call(this, rewriteIframeValue(String(value))); }
      });
    }
  }
  if (typeof Element !== 'undefined' && Element.prototype && typeof Element.prototype.setAttribute === 'function') {
    var nativeSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function(name, value) {
      if (this && this.tagName === 'IFRAME' && String(name).toLowerCase() === 'src') {
        return nativeSetAttribute.call(this, name, rewriteIframeValue(String(value)));
      }
      return nativeSetAttribute.call(this, name, value);
    };
  }
  function scanIframes(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.tagName === 'IFRAME') {
      var src = node.getAttribute && node.getAttribute('src');
      if (typeof src === 'string' && src) {
        var next = rewrite(src);
        if (next && next.href !== src && typeof node.setAttribute === 'function') node.setAttribute('src', src);
      }
    }
    if (typeof node.querySelectorAll === 'function') {
      var nested = node.querySelectorAll('iframe');
      for (var i = 0; i < nested.length; i++) scanIframes(nested[i]);
    }
  }
  if (typeof MutationObserver !== 'undefined') {
    try {
      var observer = new MutationObserver(function(mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes || [];
          for (var j = 0; j < added.length; j++) scanIframes(added[j]);
        }
      });
      var root = document.documentElement || document;
      if (root) observer.observe(root, { childList: true, subtree: true });
    } catch (e) {}
  }
})();
</script>`
}

/**
 * Rewrite absolute upstream URLs found in a JSON payload (e.g. the boot object's
 * `page` / `pageUrl`) to path-style relay URLs, so a relayed page computes the
 * OpenFox origin for its frames and postMessage checks instead of the upstream
 * one. Only absolute http(s) URLs the policy allows are touched; paths and other
 * values are left as they are.
 */
export function rewriteProxiedJsonText(text: string, context: ProxyRewriteContext): string | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  const rewriteValue = (value: unknown): unknown => {
    if (typeof value === 'string') {
      if (/^https?:\/\//i.test(value)) return rewriteProxiedUrl(value, context)
      return value
    }
    if (Array.isArray(value)) return value.map(rewriteValue)
    if (value && typeof value === 'object') {
      const out: Record<string, unknown> = {}
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) out[key] = rewriteValue(entry)
      return out
    }
    return value
  }
  return JSON.stringify(rewriteValue(parsed))
}
