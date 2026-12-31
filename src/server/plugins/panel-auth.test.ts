import { describe, expect, it } from 'vitest'
import { buildPluginProxyCookie, parseCookieHeader, pluginProxyCookieToken, PLUGIN_PROXY_COOKIE } from './panel-auth.js'

describe('plugin panel credential cookie', () => {
  it('parses a cookie header', () => {
    expect(parseCookieHeader('a=1; openfox_plugin_proxy=abc%3D; b=x=y')).toEqual({
      a: '1',
      openfox_plugin_proxy: 'abc=',
      b: 'x=y',
    })
    expect(parseCookieHeader(undefined)).toEqual({})
  })

  it('accepts the cookie only on the plugin proxy path', () => {
    const cookie = `other=1; ${PLUGIN_PROXY_COOKIE}=tok123`
    expect(pluginProxyCookieToken('/plugins/demo/proxy', cookie)).toEqual({ pluginId: 'demo', token: 'tok123' })
    expect(pluginProxyCookieToken('/plugins/demo/proxy/o/http%3A%2F%2Fh%3A1/a.js', cookie)).toEqual({
      pluginId: 'demo',
      token: 'tok123',
    })
    expect(pluginProxyCookieToken('/plugins/demo/assets/panel.js', cookie)).toBeUndefined()
    expect(pluginProxyCookieToken('/plugins/demo/proxy-session', cookie)).toBeUndefined()
    expect(pluginProxyCookieToken('/sessions', cookie)).toBeUndefined()
    expect(pluginProxyCookieToken('/plugins/demo/proxy', 'other=1')).toBeUndefined()
  })

  it('scopes the cookie to one plugin proxy path and never exposes it to JS', () => {
    const cookie = buildPluginProxyCookie('tok en', 'openfox-open-artifacts', false)
    expect(cookie).toBe(
      `${PLUGIN_PROXY_COOKIE}=tok%20en; Path=/api/plugins/openfox-open-artifacts/proxy; HttpOnly; SameSite=Strict`,
    )
    expect(buildPluginProxyCookie('tok', 'demo', true)).toContain('; Secure')
  })
})
