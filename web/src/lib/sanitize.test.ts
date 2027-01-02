// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { sanitizeSvg, sanitizeHtml } from './sanitize'

describe('sanitizeSvg', () => {
  it('keeps plain drawing markup', () => {
    const out = sanitizeSvg(
      "<svg viewBox='0 0 10 10'><circle cx='5' cy='5' r='5' fill='red'/><path d='M0 0L10 10'/></svg>",
    )
    expect(out).toContain('<svg')
    expect(out).toContain('<circle')
    expect(out).toContain('<path')
    expect(out).toContain('viewBox')
  })

  it('drops script tags and their content', () => {
    const out = sanitizeSvg("<svg viewBox='0 0 10 10'><script>alert(1)</script><circle r='5'/></svg>")
    expect(out).not.toContain('<script')
    expect(out).not.toContain('alert(1)')
    expect(out).toContain('<circle')
  })

  it('strips event handlers', () => {
    const out = sanitizeSvg("<svg onload='alert(1)'><circle onclick='alert(2)' onmouseover='alert(3)'/></svg>")
    expect(out).not.toContain('onload')
    expect(out).not.toContain('onclick')
    expect(out).not.toContain('onmouseover')
    expect(out).not.toContain('alert(')
  })

  it('blocks javascript: links and external references', () => {
    const out = sanitizeSvg(
      "<svg><a href='javascript:alert(1)'><circle/></a><use href='https://evil.example/x.svg#i'/><image href='https://evil.example/p.png'/></svg>",
    )
    expect(out).not.toContain('javascript:')
    expect(out).not.toContain('evil.example')
    expect(out).not.toContain('<a')
    expect(out).not.toContain('<use')
    expect(out).not.toContain('<image')
  })

  it('removes foreignObject and data: URLs', () => {
    const out = sanitizeSvg(
      "<svg><foreignObject><body xmlns='http://www.w3.org/1999/xhtml'><img src='x' onerror='alert(1)'/></body></foreignObject></svg>",
    )
    expect(out).not.toContain('foreignObject')
    expect(out).not.toContain('onerror')
  })

  it('returns an empty string for empty input', () => {
    expect(sanitizeSvg('')).toBe('')
  })
})

describe('sanitizeHtml', () => {
  it('keeps allowed formatting tags and class attributes', () => {
    const out = sanitizeHtml(
      'Using this plugin.\n<span class="text-accent-error font-medium">⚠ Warning</span> <code>x</code>',
    )
    expect(out).toContain('<span class="text-accent-error font-medium">')
    expect(out).toContain('<code>x</code>')
    expect(out).toContain('Using this plugin.')
  })

  it('removes script tags and event handlers', () => {
    const out = sanitizeHtml('<p>hello</p><script>alert(1)</script><img src="x" onerror="alert(2)">')
    expect(out).not.toContain('<script')
    expect(out).not.toContain('alert(1)')
    expect(out).not.toContain('onerror')
    expect(out).not.toContain('<img')
    expect(out).toContain('hello')
  })

  it('keeps safe links and drops javascript: links', () => {
    const ok = sanitizeHtml('<a href="https://example.com/docs">docs</a>')
    expect(ok).toContain('href="https://example.com/docs"')
    const bad = sanitizeHtml('<a href="javascript:alert(1)">click</a>')
    expect(bad).not.toContain('javascript:')
    expect(bad).toContain('click')
  })

  it('drops disallowed tags but keeps their text', () => {
    const out = sanitizeHtml('<div><strong>bold</strong> <iframe src="https://evil.example"></iframe> tail</div>')
    expect(out).not.toContain('<iframe')
    expect(out).not.toContain('<div')
    expect(out).toContain('bold')
    expect(out).toContain('tail')
  })

  it('returns an empty string for empty input', () => {
    expect(sanitizeHtml('')).toBe('')
  })
})
