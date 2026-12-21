// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest'
import { parseApmInstallLink, clearApmInstallLink } from './apm-install-link'

afterEach(() => {
  window.history.replaceState(null, '', '/')
})

describe('parseApmInstallLink', () => {
  it('reads repoRef and optional name', () => {
    expect(parseApmInstallLink('?apmInstall=acme%2Fskills%23v1.0.0&apmName=Skills')).toEqual({
      repoRef: 'acme/skills#v1.0.0',
      name: 'Skills',
    })
  })

  it('returns null without the param or with a blank value', () => {
    expect(parseApmInstallLink('')).toBeNull()
    expect(parseApmInstallLink('?apmInstall=')).toBeNull()
    expect(parseApmInstallLink('?apmInstall=%20%20')).toBeNull()
  })

  it('rejects refs with whitespace or leading dash', () => {
    expect(parseApmInstallLink('?apmInstall=acme%2Fskills%20x')).toBeNull()
    expect(parseApmInstallLink('?apmInstall=-g')).toBeNull()
  })
})

describe('clearApmInstallLink', () => {
  it('removes apmInstall and apmName but keeps other params', () => {
    window.history.replaceState(null, '', '/?apmInstall=acme%2Fskills&apmName=Skills&foo=bar')
    clearApmInstallLink()
    expect(window.location.search).toBe('?foo=bar')
  })

  it('is a no-op when no link param is present', () => {
    window.history.replaceState(null, '', '/p/proj1?x=1')
    clearApmInstallLink()
    expect(window.location.pathname).toBe('/p/proj1')
    expect(window.location.search).toBe('?x=1')
  })
})
