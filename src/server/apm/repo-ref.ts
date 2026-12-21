import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { extractRepoHost } from './hosts.js'

const execFileP = promisify(execFile)

export interface ResolvedRepoRef {
  /** Clone URL for the repository (ssh for self-hosted GitLab). */
  git: string
  /** Optional subdirectory inside the repository. */
  path?: string | undefined
  /** Optional git ref (#ref or browser URL branch). */
  ref?: string | undefined
  /** Self-hosted GitLab host, forwarded as APM_GITLAB_HOSTS. */
  host?: string | undefined
}

function splitRef(input: string): { body: string; ref?: string | undefined } {
  const hashIdx = input.indexOf('#')
  return hashIdx > 0 ? { body: input.slice(0, hashIdx), ref: input.slice(hashIdx + 1) } : { body: input }
}

/**
 * Parse a browser URL like `https://host/group/sub/repo/-/tree/main/dir`
 * into the clone path (`group/sub/repo`), branch and optional directory.
 */
export function parseWebRepoUrl(
  input: string,
): { path: string; ref?: string | undefined; dir?: string | undefined } | null {
  const match = input.match(/^https?:\/\/[^/]+\/(.+?)\/-\/(?:tree|blob)\/([^/]+)(?:\/(.+))?\/?$/i)
  if (!match?.[1]) return null
  const repoPath = match[1].replace(/\.git$/, '').replace(/\/+$/, '')
  const dir = match[3]?.replace(/^\/+|\/+$/g, '') || undefined
  return {
    path: repoPath,
    ref: decodeURIComponent(match[2]!),
    ...(dir ? { dir } : {}),
  }
}

async function remoteExists(sshUrl: string): Promise<boolean> {
  try {
    await execFileP('git', ['ls-remote', '--exit-code', sshUrl, 'HEAD'], {
      timeout: 8000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    return true
  } catch {
    return false
  }
}

async function remoteHasRef(sshUrl: string, ref: string): Promise<boolean> {
  // A sha or a rev expression cannot be checked with ls-remote — assume valid.
  if (/^[0-9a-f]{7,40}$/i.test(ref) || /[~^]/.test(ref)) return true
  try {
    const { stdout } = await execFileP('git', ['ls-remote', sshUrl, `refs/tags/${ref}`, `refs/heads/${ref}`, ref], {
      timeout: 8000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    return stdout.trim().length > 0
  } catch {
    return false
  }
}

async function splitRepoAndSubpath(
  host: string,
  segments: string[],
  probe: (sshUrl: string) => Promise<boolean>,
): Promise<{ git: string; path?: string | undefined }> {
  for (let i = 2; i <= segments.length; i++) {
    const repoPath = segments
      .slice(0, i)
      .join('/')
      .replace(/\.git$/, '')
    const sshUrl = `ssh://git@${host}/${repoPath}.git`
    if (await probe(sshUrl)) {
      const rest = segments.slice(i).join('/')
      return { git: sshUrl, ...(rest ? { path: rest } : {}) }
    }
  }
  // Not reachable (or single-segment repo): keep the whole path as the repo.
  const repoPath = segments.join('/').replace(/\.git$/, '')
  return { git: `ssh://git@${host}/${repoPath}.git` }
}

/**
 * Turn a user-supplied repository reference into something the APM CLI can
 * install. Self-hosted GitLab URLs are rewritten to ssh + object form so
 * local git credentials (SSH keys / credential helper) are used and nested
 * groups resolve without configuring `GITLAB_HOST`.
 *
 * Returns null for references APM already understands (GitHub/ADO shorthand,
 * local paths, bare ssh URLs without subpath, …) so the caller keeps the
 * plain positional install.
 */
export async function resolveSelfHostedRepoRef(
  repoInput: string,
  probe: (sshUrl: string) => Promise<boolean> = remoteExists,
  hasRef: (sshUrl: string, ref: string) => Promise<boolean> = remoteHasRef,
): Promise<ResolvedRepoRef | null> {
  const trimmed = repoInput.trim()
  if (!trimmed) return null
  const { body, ref: hashRef } = splitRef(trimmed)

  const web = parseWebRepoUrl(body)
  const webSegments = web ? web.path.split('/').filter(Boolean) : undefined

  let host: string | undefined
  let segments: string[] | undefined
  if (webSegments) {
    host = extractRepoHost(`${body}`)?.host
    segments = webSegments
  } else {
    const urlMatch = body.match(/^(?:https?|ssh):\/\/(?:[^@/\s]+@)?([^/\s:]+)\/(.+)$/i)
    const scpMatch = body.match(/^[a-z0-9._-]+@([^:/\s]+):(.+)$/i)
    if (urlMatch?.[1] && urlMatch[2]) {
      host = urlMatch[1].toLowerCase()
      segments = urlMatch[2]
        .replace(/\.git$/, '')
        .split('/')
        .filter(Boolean)
    } else if (scpMatch?.[1] && scpMatch[2]) {
      host = scpMatch[1].toLowerCase()
      segments = scpMatch[2]
        .replace(/\.git$/, '')
        .split('/')
        .filter(Boolean)
    } else {
      // Dotted shorthand like `git.example.com/group/sub/repo` carries the host
      // inline; treat it like a URL so self-hosted GitLab gets the ssh rewrite.
      const shorthandMatch = body.match(/^([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/(.+)$/i)
      if (shorthandMatch?.[1] && shorthandMatch[2]) {
        host = shorthandMatch[1].toLowerCase()
        segments = shorthandMatch[2]
          .replace(/\.git$/, '')
          .split('/')
          .filter(Boolean)
      }
    }
  }

  if (!host || !segments || segments.length === 0) return null
  // Only self-hosted GitLab instances (unknown hosts) need rewriting.
  if (host === 'github.com' || host.endsWith('.ghe.com') || host.endsWith('.github.com')) return null
  if (host === 'gitlab.com' || host.includes('dev.azure.com') || host.endsWith('.azure.com')) return null

  const gitlab = await hostIsGitLab(host)
  if (!gitlab) return null

  // Web URLs already tell us where the repository ends (they encode the
  // branch and directory), so no probe is needed.
  if (web) {
    const git = `ssh://git@${host}/${segments.join('/')}.git`
    const rawRef = hashRef ?? web.ref
    const ref = rawRef && (await hasRef(git, rawRef)) ? rawRef : undefined
    return {
      git,
      ...(web.dir ? { path: web.dir } : {}),
      ...(ref ? { ref } : {}),
      host,
    }
  }

  const parsed = await splitRepoAndSubpath(host, segments, probe)
  const ref = hashRef && (await hasRef(parsed.git, hashRef)) ? hashRef : undefined
  return {
    git: parsed.git,
    ...(parsed.path ? { path: parsed.path } : {}),
    ...(ref ? { ref } : {}),
    host,
  }
}

async function hostIsGitLab(host: string): Promise<boolean> {
  try {
    const res = await fetch(`https://${host}/api/v4/version`, {
      redirect: 'follow',
      signal: AbortSignal.timeout(3000),
    })
    return res.headers.get('x-gitlab-meta') !== null
  } catch {
    return false
  }
}
