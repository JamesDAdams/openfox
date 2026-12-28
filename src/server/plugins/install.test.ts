import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildIfNeeded, installPluginFromNpm, installPluginFromPath, parseGithubUrl } from './install.js'

const { execFileMock } = vi.hoisted(() => {
  const execFileMock: any = vi.fn()
  execFileMock[Symbol.for('nodejs.util.promisify.custom')] = async (command: string, args: string[], opts: unknown) => {
    execFileMock(command, args, opts)
    return { stdout: '', stderr: '' }
  }
  return { execFileMock }
})

vi.mock('node:child_process', () => ({ execFile: execFileMock }))
vi.mock('../utils/shell.js', () => ({ buildProxyEnv: async () => ({}) }))

const realPlatform = process.platform

function setPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { value: platform })
}

describe('parseGithubUrl', () => {
  it('accepts the plain repository URL', () => {
    expect(parseGithubUrl('https://github.com/user/repo')).toEqual({
      owner: 'user',
      repo: 'repo',
      cloneUrl: 'https://github.com/user/repo.git',
    })
  })

  it('normalizes a trailing .git', () => {
    expect(parseGithubUrl('https://github.com/user/repo.git').cloneUrl).toBe('https://github.com/user/repo.git')
  })

  it('normalizes a trailing slash', () => {
    expect(parseGithubUrl('https://github.com/user/repo/').cloneUrl).toBe('https://github.com/user/repo.git')
  })

  it('normalizes a tree/branch URL copied from the GitHub UI', () => {
    expect(parseGithubUrl('https://github.com/user/repo/tree/main')).toEqual({
      owner: 'user',
      repo: 'repo',
      cloneUrl: 'https://github.com/user/repo.git',
    })
  })

  it('rejects non-GitHub URLs and unsafe repository names', () => {
    expect(() => parseGithubUrl('https://example.com/user/repo')).toThrow('Invalid GitHub URL')
    expect(() => parseGithubUrl('https://github.com/user/repo<script>')).toThrow('Invalid repository name')
  })
})

describe('installPluginFromPath', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'openfox-plugin-install-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('copies the plugin and skips node_modules and .git', async () => {
    const source = join(root, 'source-plugin')
    await mkdir(join(source, 'node_modules', 'dep'), { recursive: true })
    await mkdir(join(source, '.git'), { recursive: true })
    await writeFile(join(source, 'package.json'), JSON.stringify({ name: 'source-plugin', version: '1.0.0' }))
    await writeFile(join(source, 'index.js'), 'export function register() {}')

    const pluginsDir = join(root, 'plugins')
    const target = await installPluginFromPath(source, pluginsDir)

    expect(target).toBe(join(pluginsDir, 'source-plugin'))
    const entries = await readdir(target)
    expect(entries).toContain('index.js')
    expect(entries).not.toContain('node_modules')
    expect(entries).not.toContain('.git')
  })
})

describe('npm invocations', () => {
  let root: string

  beforeEach(async () => {
    vi.clearAllMocks()
    root = await mkdtemp(join(tmpdir(), 'openfox-plugin-npm-'))
  })

  afterEach(async () => {
    setPlatform(realPlatform)
    await rm(root, { recursive: true, force: true })
  })

  it('runs npm through the shell on Windows (npm.cmd is not directly spawnable)', async () => {
    setPlatform('win32')
    await installPluginFromNpm('openfox-github-copilot', join(root, 'plugins'))

    const [command, args, options] = execFileMock.mock.calls[0]!
    expect(command).toBe(
      'npm install --no-audit --no-fund --prefix ' + join(root, 'plugins') + ' openfox-github-copilot',
    )
    expect(args).toEqual([])
    expect(options.shell).toBe(true)
    expect(options.windowsHide).toBe(true)
  })

  it('quotes arguments containing spaces when running npm through the shell on Windows', async () => {
    setPlatform('win32')
    const pluginsDir = join(root, 'Foo Bar', 'plugins')
    await installPluginFromNpm('openfox-github-copilot', pluginsDir)

    const [command] = execFileMock.mock.calls[0]!
    expect(command).toBe(`npm install --no-audit --no-fund --prefix "${pluginsDir}" openfox-github-copilot`)
  })

  it('runs npm from argv without a shell elsewhere', async () => {
    setPlatform('linux')
    await installPluginFromNpm('openfox-github-copilot', join(root, 'plugins'))

    const [command, args, options] = execFileMock.mock.calls[0]!
    expect(command).toBe('npm')
    expect(args).toEqual([
      'install',
      '--no-audit',
      '--no-fund',
      '--prefix',
      join(root, 'plugins'),
      'openfox-github-copilot',
    ])
    expect(options.shell).toBe(false)
  })

  it('builds a plugin through the shell on Windows', async () => {
    setPlatform('win32')
    const dir = join(root, 'plugin')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'plugin', scripts: { build: 'tsup' } }))

    await buildIfNeeded(dir)

    expect(execFileMock).toHaveBeenCalledTimes(2)
    expect(execFileMock.mock.calls[0]![0]).toBe('npm install --no-audit --no-fund')
    expect(execFileMock.mock.calls[1]![0]).toBe('npm run build')
    expect(execFileMock.mock.calls[1]![2].shell).toBe(true)
  })
})
