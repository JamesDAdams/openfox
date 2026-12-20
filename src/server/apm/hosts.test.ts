import { afterEach, describe, expect, it } from 'vitest'
import { detectGitLabHosts, extractRepoHost, setApmHostProbeForTests } from './hosts.js'

afterEach(() => {
  setApmHostProbeForTests(null)
})

describe('extractRepoHost', () => {
  it('extracts hosts from URLs, scp refs and dotted shorthands', () => {
    expect(extractRepoHost('http://git.corp.example.com/group/sub/repo/path')).toEqual({
      host: 'git.corp.example.com',
      scheme: 'http',
    })
    expect(extractRepoHost('https://gitlab.com/group/repo#v1')).toEqual({
      host: 'gitlab.com',
      scheme: 'https',
    })
    expect(extractRepoHost('git@git.corp.example.com:group/repo.git')).toEqual({
      host: 'git.corp.example.com',
      scheme: 'https',
    })
    expect(extractRepoHost('git.corp.example.com/group/sub/repo')).toEqual({
      host: 'git.corp.example.com',
      scheme: 'https',
    })
    expect(extractRepoHost('owner/repo')).toBeUndefined()
  })
})

describe('detectGitLabHosts', () => {
  it('classifies known hosts without probing', async () => {
    setApmHostProbeForTests(() => {
      throw new Error('should not probe known hosts')
    })
    expect(
      await detectGitLabHosts(['https://gitlab.com/group/repo', 'owner/repo', 'https://dev.azure.com/org/p/_git/r']),
    ).toEqual(['gitlab.com'])
  })

  it('probes self-hosted hosts and reports only GitLab instances', async () => {
    const probed: string[] = []
    setApmHostProbeForTests(async (host) => {
      probed.push(host)
      return host === 'git.corp.example.com'
    })
    const hosts = await detectGitLabHosts([
      'http://git.corp.example.com/group/sub/repo/common',
      'https://plain.example.com/team/repo',
    ])
    expect(hosts).toEqual(['git.corp.example.com'])
    expect(probed).toEqual(['git.corp.example.com', 'plain.example.com'])
  })
})
