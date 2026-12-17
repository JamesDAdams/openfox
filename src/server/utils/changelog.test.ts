/**
 * Changelog Util Tests
 *
 * Covers helpers in src/server/utils/changelog.ts.
 */

import { describe, it, expect } from 'vitest'
import {
  changelogFilename,
  extractVersionSection,
  hasVersionSection,
  parseVersionHeading,
  resolveChangelogLocale,
  selectChangelog,
  trimChangelog,
} from './changelog.js'

const FULL = `# Changelog

## 2.0.115 - 2026-08-11

### Features

- Bullet 115

## 2.0.114 - 2026-08-10

### Bug Fixes

- Bullet 114

## [2.0.0] - 2026-06-21

### Features

- Ancient
`

describe('parseVersionHeading', () => {
  it('parses a plain version heading', () => {
    expect(parseVersionHeading('## 2.0.115 - 2026-08-11')).toBe('2.0.115')
  })

  it('parses a bracketed version heading', () => {
    expect(parseVersionHeading('## [2.0.0] - 2026-06-21')).toBe('2.0.0')
  })

  it('returns null for non-version headings', () => {
    expect(parseVersionHeading('## Something Else')).toBeNull()
    expect(parseVersionHeading('# Changelog')).toBeNull()
    expect(parseVersionHeading('### Features')).toBeNull()
  })
})

describe('trimChangelog', () => {
  it('returns the full content when no since is given', () => {
    expect(trimChangelog(FULL)).toBe(FULL)
  })

  it('returns the full content when since is invalid', () => {
    expect(trimChangelog(FULL, 'not-a-version')).toBe(FULL)
    expect(trimChangelog(FULL, '')).toBe(FULL)
  })

  it('keeps only sections newer than since', () => {
    const trimmed = trimChangelog(FULL, '2.0.113')
    expect(trimmed).toContain('## 2.0.115 - 2026-08-11')
    expect(trimmed).toContain('## 2.0.114 - 2026-08-10')
    expect(trimmed).toContain('- Bullet 115')
    expect(trimmed).toContain('- Bullet 114')
    expect(trimmed).not.toContain('## [2.0.0] - 2026-06-21')
    expect(trimmed).not.toContain('Ancient')
  })

  it('includes every section when skipping many versions', () => {
    const trimmed = trimChangelog(FULL, '1.0.0')
    expect(trimmed).toContain('## 2.0.115 - 2026-08-11')
    expect(trimmed).toContain('## 2.0.114 - 2026-08-10')
    expect(trimmed).toContain('## [2.0.0] - 2026-06-21')
    expect(trimmed).toContain('Ancient')
  })

  it('excludes the section matching since itself', () => {
    const trimmed = trimChangelog(FULL, '2.0.115')
    expect(trimmed).not.toContain('Bullet 115')
    expect(trimmed).toContain('# Changelog')
  })

  it('keeps the title when nothing is newer', () => {
    expect(trimChangelog(FULL, '9.9.9')).toBe('# Changelog')
  })

  it('keeps non-version headings instead of silently dropping them', () => {
    const withExtras = `${FULL}\n## v2.0.116 - 2026-08-12\n\n### Features\n\n- Next\n\n## Unreleased\n\n### Features\n\n- Coming soon\n`
    const trimmed = trimChangelog(withExtras, '2.0.115')
    expect(trimmed).toContain('## v2.0.116 - 2026-08-12')
    expect(trimmed).toContain('- Next')
    expect(trimmed).toContain('## Unreleased')
    expect(trimmed).toContain('- Coming soon')
  })
})

describe('resolveChangelogLocale', () => {
  it('honours an explicit request locale over the setting', () => {
    expect(resolveChangelogLocale('fr', 'en')).toBe('fr')
    expect(resolveChangelogLocale('en', 'fr')).toBe('en')
  })

  it('falls back to the display.locale setting when explicit', () => {
    expect(resolveChangelogLocale(undefined, 'fr')).toBe('fr')
    expect(resolveChangelogLocale(undefined, 'en')).toBe('en')
  })

  it('resolves automatic to English, like the rest of the server', () => {
    expect(resolveChangelogLocale(undefined, 'automatic')).toBe('en')
    expect(resolveChangelogLocale(undefined, null)).toBe('en')
    expect(resolveChangelogLocale('', 'automatic')).toBe('en')
  })
})

describe('changelogFilename', () => {
  it('maps each locale to its changelog file', () => {
    expect(changelogFilename('en')).toBe('CHANGELOG.md')
    expect(changelogFilename('fr')).toBe('CHANGELOG-FR.md')
  })
})

describe('hasVersionSection', () => {
  it('detects whether the content has a parseable version section', () => {
    expect(hasVersionSection(FULL)).toBe(true)
    expect(hasVersionSection('# Journal des modifications')).toBe(false)
  })
})

describe('extractVersionSection', () => {
  it('returns only the requested version section', () => {
    const section = extractVersionSection(FULL, '2.0.114')
    expect(section).toBe('## 2.0.114 - 2026-08-10\n\n### Bug Fixes\n\n- Bullet 114')
  })

  it('returns null for an absent version', () => {
    expect(extractVersionSection(FULL, '9.9.9')).toBeNull()
  })
})

describe('selectChangelog', () => {
  const EN = '# Changelog\n\n## 3.3.0 - 2026-12-16\n\n### Features\n\n- English bullet\n'
  const FR = '# Journal des modifications\n\n## 3.3.0 - 2026-12-16\n\n### Fonctionnalités\n\n- Puce française\n'

  it('serves the French file when the resolved locale is fr', () => {
    expect(selectChangelog({ en: EN, fr: FR }, { locale: 'fr' })).toBe(FR)
    expect(selectChangelog({ en: EN, fr: FR }, { setting: 'fr' })).toBe(FR)
  })

  it('serves English when the locale is en or automatic', () => {
    expect(selectChangelog({ en: EN, fr: FR }, { locale: 'en' })).toBe(EN)
    expect(selectChangelog({ en: EN, fr: FR }, { setting: 'automatic' })).toBe(EN)
  })

  it('lets the request locale win over the stored setting', () => {
    expect(selectChangelog({ en: EN, fr: FR }, { locale: 'fr', setting: 'en' })).toBe(FR)
    expect(selectChangelog({ en: EN, fr: FR }, { locale: 'en', setting: 'fr' })).toBe(EN)
  })

  it('falls back to English when the French file is missing or has no version section', () => {
    expect(selectChangelog({ en: EN, fr: null }, { locale: 'fr' })).toBe(EN)
    expect(selectChangelog({ en: EN, fr: '# Journal des modifications' }, { locale: 'fr' })).toBe(EN)
  })

  it('trims the chosen file with since', () => {
    const frTwo = FR + '\n## 3.2.0 - 2026-12-16\n\n### Améliorations\n\n- Ancienne puce\n'
    const trimmed = selectChangelog({ en: EN, fr: frTwo }, { locale: 'fr', since: '3.2.0' })
    expect(trimmed).toContain('- Puce française')
    expect(trimmed).not.toContain('Ancienne puce')
  })
})
