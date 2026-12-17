/**
 * Changelog helpers: parse version headings and trim the changelog to only the
 * sections newer than a given version, so an updated user sees what changed
 * since the version they were previously running.
 */

const VERSION_HEADING_RE = /^##\s+\[?(\d+\.\d+\.\d+)\]?(?:\s+-.*)?$/

interface Section {
  heading: string
  body: string[]
}

function parseVersion(version: string): number[] | null {
  const parts = version.split('.')
  if (parts.length !== 3) return null
  const nums = parts.map((part) => Number(part))
  if (nums.some((num) => !Number.isInteger(num))) return null
  return nums
}

function isValidVersion(version: string): boolean {
  return parseVersion(version) !== null
}

function gtVersion(a: string, b: string): boolean {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  if (!pa || !pb) return false
  for (let i = 0; i < 3; i++) {
    const x = pa[i]!
    const y = pb[i]!
    if (x !== y) return x > y
  }
  return false
}

export type ChangelogLocale = 'en' | 'fr'

/**
 * Pick the changelog language: an explicit `locale` query wins, otherwise the
 * stored `display.locale` setting only applies when it is explicit ('fr').
 * 'automatic' resolves to 'en' — like the rest of the server, which cannot
 * know the browser language.
 */
export function resolveChangelogLocale(requested: unknown, setting: string | null | undefined): ChangelogLocale {
  const value = typeof requested === 'string' && requested !== '' ? requested : setting
  return value === 'fr' ? 'fr' : 'en'
}

export function changelogFilename(locale: ChangelogLocale): string {
  return locale === 'fr' ? 'CHANGELOG-FR.md' : 'CHANGELOG.md'
}

/**
 * Pick the changelog to serve: the French file when the requested/setting
 * locale is `fr` and it contains at least one `## X.Y.Z` section, otherwise the
 * English file. `since` trims the chosen file to the versions newer than it.
 * Missing/empty files fall back to the English content (never an error).
 */
export function selectChangelog(
  files: { en: string | null; fr: string | null },
  options: { locale?: unknown; setting?: string | null; since?: string },
): string {
  const { locale, setting, since } = options
  const pick = (content: string | null): string | null => {
    if (!content || !hasVersionSection(content)) return null
    return since ? trimChangelog(content, since) : content
  }
  const resolved = resolveChangelogLocale(locale, setting)
  return (resolved === 'fr' ? pick(files.fr) : null) ?? pick(files.en) ?? ''
}

/** True when the content contains at least one parseable `## X.Y.Z` section. */
export function hasVersionSection(content: string): boolean {
  return content.split('\n').some((line) => line.startsWith('## ') && parseVersionHeading(line) !== null)
}

/** Body of the `## <version>` section (heading included), or null when absent. */
export function extractVersionSection(content: string, version: string): string | null {
  const lines = content.split('\n')
  let start = -1
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (line.startsWith('## ') && parseVersionHeading(line) === version) {
      start = i
      break
    }
  }
  if (start === -1) return null
  const out: string[] = []
  for (let i = start; i < lines.length; i++) {
    const line = lines[i]!
    if (i > start && line.startsWith('## ')) break
    out.push(line)
  }
  return out.join('\n').trimEnd()
}

export function parseVersionHeading(line: string): string | null {
  const match = VERSION_HEADING_RE.exec(line.trimEnd())
  return match ? (match[1] ?? null) : null
}

export function trimChangelog(content: string, since?: string): string {
  if (!since || !isValidVersion(since)) return content

  const lines = content.split('\n')

  let i = 0
  const header: string[] = []
  for (; i < lines.length; i++) {
    const line = lines[i]!
    if (line.startsWith('## ')) break
    header.push(line)
  }

  const sections: Section[] = []
  let current: Section | null = null
  for (; i < lines.length; i++) {
    const line = lines[i]!
    if (line.startsWith('## ')) {
      current = { heading: line, body: [] }
      sections.push(current)
    } else if (current) {
      current.body.push(line)
    }
  }

  const kept = sections.filter((section) => {
    const version = parseVersionHeading(section.heading)
    // Unparseable headings (prereleases, "Unreleased", v-prefixed…) are kept
    // rather than silently dropped, so no future changelog content vanishes.
    return version === null || gtVersion(version, since)
  })

  if (kept.length === 0) return header.join('\n').trimEnd()

  const parts = [header.join('\n'), ...kept.map((section) => [section.heading, ...section.body].join('\n'))]
  return parts
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()
}
