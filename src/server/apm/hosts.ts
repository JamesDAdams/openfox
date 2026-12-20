/**
 * Self-hosted Git host classification for the APM CLI.
 *
 * APM only resolves nested namespaces (`group/sub/repo/path`) and GitLab
 * authentication when the host is classified as GitLab (or GitHub/ADO).
 * Self-hosted GitLab instances must be listed in `GITLAB_HOST` or
 * `APM_GITLAB_HOSTS`; otherwise APM treats the whole path as a single repo.
 */

export type ApmHostKind = 'github' | 'gitlab' | 'other' | 'unknown'

const KNOWN_GITHUB_HOSTS = new Set(['github.com', 'ghe.com'])
const KNOWN_GITLAB_HOSTS = new Set(['gitlab.com'])

const hostKinds = new Map<string, ApmHostKind>()

export type ApmHostProbe = (host: string, scheme: 'http' | 'https') => Promise<boolean>

let hostProbeOverride: ApmHostProbe | null = null

export function setApmHostProbeForTests(probe: ApmHostProbe | null): void {
  hostProbeOverride = probe
  hostKinds.clear()
}

/** Extract the hostname from a repo ref: full URL (git@host in ssh://) or dotted shorthand. */
export function extractRepoHost(repoRef: string): { host: string; scheme: 'http' | 'https' } | undefined {
  const trimmed = repoRef.trim()
  const urlMatch = trimmed.match(/^(https?):\/\/([^/\s:]+)/i)
  if (urlMatch) {
    return { host: urlMatch[2]!.toLowerCase(), scheme: urlMatch[1]!.toLowerCase() === 'http' ? 'http' : 'https' }
  }
  const sshUrlMatch = trimmed.match(/^ssh:\/\/(?:[^@/\s]+@)?([^/\s:]+)/i)
  if (sshUrlMatch) {
    return { host: sshUrlMatch[1]!.toLowerCase(), scheme: 'https' }
  }
  const scpMatch = trimmed.match(/^[a-z0-9._-]+@([^:/\s]+):/i)
  if (scpMatch) {
    return { host: scpMatch[1]!.toLowerCase(), scheme: 'https' }
  }
  const shorthandMatch = trimmed.match(/^([a-z0-9-]+(?:\.[a-z0-9-]+)+)\//i)
  if (shorthandMatch) {
    return { host: shorthandMatch[1]!.toLowerCase(), scheme: 'https' }
  }
  return undefined
}

async function defaultProbe(host: string, scheme: 'http' | 'https'): Promise<boolean> {
  try {
    const res = await fetch(`${scheme}://${host}/api/v4/version`, {
      redirect: 'follow',
      signal: AbortSignal.timeout(3000),
    })
    return res.headers.get('x-gitlab-meta') !== null
  } catch {
    return false
  }
}

async function classifyHost(host: string, scheme: 'http' | 'https'): Promise<ApmHostKind> {
  const cached = hostKinds.get(host)
  if (cached) return cached

  let kind: ApmHostKind
  if (KNOWN_GITLAB_HOSTS.has(host)) {
    kind = 'gitlab'
  } else if (KNOWN_GITHUB_HOSTS.has(host) || host.endsWith('.ghe.com') || host.endsWith('.github.com')) {
    kind = 'github'
  } else if (host.endsWith('.azure.com') || host.includes('dev.azure.com')) {
    kind = 'other'
  } else {
    const probe = hostProbeOverride ?? defaultProbe
    kind = (await probe(host, scheme)) ? 'gitlab' : 'other'
  }
  hostKinds.set(host, kind)
  return kind
}

/**
 * Hosts from `repoRefs` that should be added to `APM_GITLAB_HOSTS` so the APM
 * CLI resolves nested GitLab groups and uses GitLab token auth.
 */
export async function detectGitLabHosts(repoRefs: string[]): Promise<string[]> {
  const found = new Set<string>()
  for (const ref of repoRefs) {
    const parsed = extractRepoHost(ref)
    if (!parsed) continue
    if ((await classifyHost(parsed.host, parsed.scheme)) === 'gitlab') {
      found.add(parsed.host)
    }
  }
  return Array.from(found).sort()
}
