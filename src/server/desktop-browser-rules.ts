export type BrowserRuleMode = 'allow' | 'deny'

export interface BrowserUrlRule {
  mode: BrowserRuleMode
  pattern: string
}

export function parseBrowserRules(raw: string | null | undefined): BrowserUrlRule[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (entry): entry is { mode: string; pattern: string } =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          ((entry as { mode?: unknown }).mode === 'allow' || (entry as { mode?: unknown }).mode === 'deny') &&
          typeof (entry as { pattern?: unknown }).pattern === 'string',
      )
      .map((entry) => ({
        mode: entry.mode as BrowserRuleMode,
        pattern: entry.pattern.trim(),
      }))
  } catch {
    return []
  }
}

export function matchesBrowserUrlPattern(rawUrl: string, rawPattern: string): boolean {
  const pattern = rawPattern.trim().toLowerCase()
  if (!pattern) return false
  if (pattern === '*') return true

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return rawUrl.toLowerCase().includes(pattern)
  }

  const host = parsed.hostname.toLowerCase()
  const full = rawUrl.toLowerCase()

  if (pattern.startsWith('http://') || pattern.startsWith('https://')) {
    return full.startsWith(pattern)
  }
  if (pattern.startsWith('*.')) {
    const suffix = pattern.slice(2)
    return host === suffix || host.endsWith(`.${suffix}`)
  }
  return host === pattern || host.endsWith(`.${pattern}`)
}

/**
 * Evaluate ordered Allow/Deny URL rules:
 * - Any matching `deny` rule blocks access immediately.
 * - If at least one `allow` rule is configured, the URL must match one of them.
 * - When no `allow` rules exist, unmatched URLs are permitted.
 */
export function evaluateBrowserUrlRules(rawUrl: string, rules: BrowserUrlRule[]): boolean {
  const valid = rules.filter((r) => r.pattern.trim().length > 0)
  if (valid.length === 0) return true

  for (const rule of valid) {
    if (rule.mode === 'deny' && matchesBrowserUrlPattern(rawUrl, rule.pattern)) {
      return false
    }
  }
  const allowRules = valid.filter((r) => r.mode === 'allow')
  if (allowRules.length === 0) return true
  return allowRules.some((rule) => matchesBrowserUrlPattern(rawUrl, rule.pattern))
}
