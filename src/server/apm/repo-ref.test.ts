import { afterEach, describe, expect, it } from 'vitest'
import { parseWebRepoUrl, resolveSelfHostedRepoRef } from './repo-ref.js'
import { setApmHostProbeForTests } from './hosts.js'

afterEach(() => {
  setApmHostProbeForTests(null)
})

describe('parseWebRepoUrl', () => {
  it('parses a GitLab tree URL into path, branch and subdirectory', () => {
    expect(parseWebRepoUrl('https://git.example.com/gtec/gtec-mobile/mobile-ai/-/tree/main/common')).toEqual({
      path: 'gtec/gtec-mobile/mobile-ai',
      ref: 'main',
      dir: 'common',
    })
  })
})

describe('resolveSelfHostedRepoRef', () => {
  it('rewrites a self-hosted GitLab http URL into ssh + path form', async () => {
    // The host answers as GitLab; repo covers two segments, /common is the subdir.
    const realFetch = globalThis.fetch
    globalThis.fetch = (async () =>
      new Response('{}', { status: 401, headers: { 'x-gitlab-meta': '{"version":"1"}' } })) as typeof fetch
    try {
      const resolved = await resolveSelfHostedRepoRef(
        'http://git.ra1.intra.groupama.fr/gtec/gtec-mobile/mobile-ai/common',
        async (sshUrl) => sshUrl === 'ssh://git@git.ra1.intra.groupama.fr/gtec/gtec-mobile/mobile-ai.git',
      )
      expect(resolved).toEqual({
        git: 'ssh://git@git.ra1.intra.groupama.fr/gtec/gtec-mobile/mobile-ai.git',
        path: 'common',
        host: 'git.ra1.intra.groupama.fr',
      })
    } finally {
      globalThis.fetch = realFetch
    }
  })

  it('uses the branch and subdirectory of a browser tree URL', async () => {
    const realFetch = globalThis.fetch
    globalThis.fetch = (async () =>
      new Response('{}', { status: 404, headers: { 'x-gitlab-meta': '{"version":"1"}' } })) as typeof fetch
    try {
      const resolved = await resolveSelfHostedRepoRef(
        'https://git.example.com/gtec/gtec-mobile/mobile-ai/-/tree/main/common',
        async () => true,
        async () => true,
      )
      expect(resolved).toMatchObject({
        git: 'ssh://git@git.example.com/gtec/gtec-mobile/mobile-ai.git',
        ref: 'main',
        path: 'common',
      })
    } finally {
      globalThis.fetch = realFetch
    }
  })

  it('leaves GitHub and public GitLab references untouched', async () => {
    expect(await resolveSelfHostedRepoRef('owner/repo')).toBeNull()
    expect(await resolveSelfHostedRepoRef('https://github.com/owner/repo')).toBeNull()
    expect(await resolveSelfHostedRepoRef('https://gitlab.com/owner/repo')).toBeNull()
  })

  it('rewrites a self-hosted GitLab dotted shorthand ref with subdir and ref', async () => {
    const realFetch = globalThis.fetch
    globalThis.fetch = (async () =>
      new Response('{}', { status: 401, headers: { 'x-gitlab-meta': '{"version":"1"}' } })) as typeof fetch
    try {
      const resolved = await resolveSelfHostedRepoRef(
        'git.ra1.intra.groupama.fr/gtec/gtec-mobile/mobile-ai/common#common-v1.0.0',
        async (sshUrl) => sshUrl === 'ssh://git@git.ra1.intra.groupama.fr/gtec/gtec-mobile/mobile-ai.git',
        async () => true,
      )
      expect(resolved).toEqual({
        git: 'ssh://git@git.ra1.intra.groupama.fr/gtec/gtec-mobile/mobile-ai.git',
        path: 'common',
        ref: 'common-v1.0.0',
        host: 'git.ra1.intra.groupama.fr',
      })
    } finally {
      globalThis.fetch = realFetch
    }
  })

  it('drops a missing ref so the install falls back to the default branch', async () => {
    const realFetch = globalThis.fetch
    globalThis.fetch = (async () =>
      new Response('{}', { status: 401, headers: { 'x-gitlab-meta': '{"version":"1"}' } })) as typeof fetch
    try {
      const resolved = await resolveSelfHostedRepoRef(
        'git.ra1.intra.groupama.fr/gtec/gtec-mobile/mobile-ai/common#missing-v9.9.9',
        async (sshUrl) => sshUrl === 'ssh://git@git.ra1.intra.groupama.fr/gtec/gtec-mobile/mobile-ai.git',
        async () => false,
      )
      expect(resolved).toEqual({
        git: 'ssh://git@git.ra1.intra.groupama.fr/gtec/gtec-mobile/mobile-ai.git',
        path: 'common',
        host: 'git.ra1.intra.groupama.fr',
      })
    } finally {
      globalThis.fetch = realFetch
    }
  })
})
