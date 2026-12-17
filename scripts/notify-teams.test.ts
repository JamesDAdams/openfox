import { describe, it, expect } from 'vitest'
import { buildReleaseCard, versionFromTag } from './notify-teams.js'
import { extractVersionSection } from '../src/server/utils/changelog.js'

const CHANGELOG_FR = `# Journal des modifications

## 3.3.0 - 2026-12-16

### Fonctionnalités

- **Le dossier du projet s'ouvre dans l'application de votre choix** — menu déroulant.

## 3.2.0 - 2026-12-16

### Fonctionnalités

- **Niveaux de liste blanche** — intégrés au cœur.

### Corrections de bugs

- **Plus de confirmation** — refus automatique.
`

describe('versionFromTag', () => {
  it('strips the leading v from a release tag', () => {
    expect(versionFromTag('v3.3.0')).toBe('3.3.0')
    expect(versionFromTag('3.3.0')).toBe('3.3.0')
  })
})

describe('extractVersionSection', () => {
  it('returns only the requested version section', () => {
    const section = extractVersionSection(CHANGELOG_FR, '3.3.0')
    expect(section).toContain('## 3.3.0 - 2026-12-16')
    expect(section).toContain('- **Le dossier du projet')
    expect(section).not.toContain('3.2.0')
    expect(section).not.toContain('Plus de confirmation')
  })

  it('stops at the next version heading', () => {
    const section = extractVersionSection(CHANGELOG_FR, '3.2.0')
    expect(section).toContain('- **Plus de confirmation**')
    expect(section).not.toContain('3.3.0')
  })

  it('returns null when the version is absent', () => {
    expect(extractVersionSection(CHANGELOG_FR, '9.9.9')).toBeNull()
  })
})

describe('buildReleaseCard', () => {
  const card = buildReleaseCard({
    version: '3.3.0',
    section: extractVersionSection(CHANGELOG_FR, '3.3.0') ?? '',
    releaseUrl: 'https://github.com/JamesDAdams/openfox/releases/tag/v3.3.0',
  }) as {
    type: string
    attachments: Array<{
      contentType: string
      content: { body: Array<{ text?: string }>; actions: Array<{ url: string }> }
    }>
  }

  it('posts an Adaptive Card message', () => {
    expect(card.type).toBe('message')
    expect(card.attachments[0]?.contentType).toBe('application/vnd.microsoft.card.adaptive')
  })

  it('titles the card with the version and translates categories to French', () => {
    const texts = card.attachments[0]?.content.body.map((block) => block.text ?? '')
    expect(texts?.[0]).toBe('OpenFox 3.3.0')
    expect(texts).toContain('Fonctionnalités')
    expect(texts).toContain("**Le dossier du projet s'ouvre dans l'application de votre choix** — menu déroulant.")
    expect(texts?.join('\n')).not.toContain('3.2.0')
  })

  it('links to the GitHub release', () => {
    expect(card.attachments[0]?.content.actions[0]?.url).toBe(
      'https://github.com/JamesDAdams/openfox/releases/tag/v3.3.0',
    )
  })
})
