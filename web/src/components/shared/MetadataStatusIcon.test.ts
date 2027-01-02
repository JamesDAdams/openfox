import { describe, it, expect } from 'vitest'
import { decodeHtmlEntities } from './MetadataStatusIcon'

describe('decodeHtmlEntities', () => {
  it('decodes the supported entities', () => {
    expect(decodeHtmlEntities('a &amp; b &lt;tag&gt; &quot;x&quot; &#39;y&#39; &apos;z&apos;&nbsp;ok')).toBe(
      "a & b <tag> \"x\" 'y' 'z' ok",
    )
  })

  it('leaves unknown entities and html text untouched', () => {
    expect(decodeHtmlEntities('&unknown; <b>text</b> &amp')).toBe('&unknown; <b>text</b> &amp')
  })
})
