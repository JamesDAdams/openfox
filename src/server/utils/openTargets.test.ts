import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'

vi.mock('node:os', () => ({ platform: vi.fn(), homedir: vi.fn(() => '/Users/dev') }))
vi.mock('node:fs/promises', () => ({ mkdir: vi.fn(), access: vi.fn() }))
vi.mock('node:child_process', () => ({ execFile: vi.fn() }))
vi.mock('./which.js', () => ({ which: vi.fn() }))
vi.mock('../i18n.js', () => ({ serverT: (tx: { en: string; fr: string }) => tx.en }))

import { platform } from 'node:os'
import { access, mkdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { which } from './which.js'
import { listOpenTargets, openInTarget } from './openTargets.js'

type ExecFileCallback = (err: NodeJS.ErrnoException | null, stdout?: string, stderr?: string) => void

function mockExecFileSuccess(): void {
  vi.mocked(execFile).mockImplementation(((_cmd: string, _args: string[], _opts: unknown, cb: ExecFileCallback) => {
    cb(null)
    return undefined
  }) as unknown as typeof execFile)
}

function mockExecFileFailure(code: number | string, message: string): void {
  vi.mocked(execFile).mockImplementation(((_cmd: string, _args: string[], _opts: unknown, cb: ExecFileCallback) => {
    cb(Object.assign(new Error(message), { code }) as NodeJS.ErrnoException)
    return undefined
  }) as unknown as typeof execFile)
}

beforeEach(() => {
  vi.mocked(access).mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }))
})

afterEach(() => {
  vi.resetAllMocks()
})

describe('listOpenTargets', () => {
  it('returns the fixed target order on macOS with folder and terminal always available', async () => {
    vi.mocked(platform).mockReturnValue('darwin')
    vi.mocked(which).mockResolvedValue(null)

    const targets = await listOpenTargets()

    expect(targets.map((t) => t.id)).toEqual(['folder', 'vscode', 'xcode', 'android-studio', 'intellij', 'terminal'])
    expect(targets.find((t) => t.id === 'folder')).toMatchObject({ label: 'Finder', available: true })
    expect(targets.find((t) => t.id === 'terminal')).toMatchObject({ label: 'Terminal', available: true })
    expect(targets.find((t) => t.id === 'vscode')?.available).toBe(false)
  })

  it('marks editors found on PATH as available', async () => {
    vi.mocked(platform).mockReturnValue('darwin')
    vi.mocked(which).mockImplementation(async (cmd) => (cmd === 'code' ? '/usr/local/bin/code' : null))

    const targets = await listOpenTargets()
    expect(targets.find((t) => t.id === 'vscode')?.available).toBe(true)
    expect(targets.find((t) => t.id === 'intellij')?.available).toBe(false)
  })

  it('marks editors available through their macOS app bundle', async () => {
    vi.mocked(platform).mockReturnValue('darwin')
    vi.mocked(which).mockResolvedValue(null)
    vi.mocked(access).mockImplementation(async (path) => {
      if (path === '/Applications/Xcode.app') return undefined
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    })

    const targets = await listOpenTargets()
    expect(targets.find((t) => t.id === 'xcode')?.available).toBe(true)
  })

  it('labels the folder target per platform', async () => {
    vi.mocked(platform).mockReturnValue('win32')
    vi.mocked(which).mockResolvedValue(null)
    expect((await listOpenTargets()).find((t) => t.id === 'folder')?.label).toBe('Explorer')

    vi.mocked(platform).mockReturnValue('linux')
    expect((await listOpenTargets()).find((t) => t.id === 'folder')?.label).toBe('Files')
  })
})

describe('openInTarget', () => {
  it('creates the directory, then opens it with the platform opener for target=folder', async () => {
    vi.mocked(platform).mockReturnValue('linux')
    mockExecFileSuccess()

    await openInTarget('/tmp/some/dir', 'folder')

    expect(mkdir).toHaveBeenCalledWith('/tmp/some/dir', { recursive: true })
    expect(execFile).toHaveBeenCalledWith('xdg-open', ['/tmp/some/dir'], { timeout: 5000 }, expect.any(Function))
  })

  it('uses explorer for target=folder on Windows and ignores exit code 1', async () => {
    vi.mocked(platform).mockReturnValue('win32')
    mockExecFileFailure(1, 'explorer exited with code 1')

    await expect(openInTarget('C:\\some\\dir', 'folder')).resolves.toBeUndefined()
    expect(execFile).toHaveBeenCalledWith('explorer', ['C:\\some\\dir'], { timeout: 5000 }, expect.any(Function))
  })

  it('opens a macOS terminal with `open -a Terminal`', async () => {
    vi.mocked(platform).mockReturnValue('darwin')
    mockExecFileSuccess()

    await openInTarget('/tmp/dir', 'terminal')

    expect(execFile).toHaveBeenCalledWith(
      'open',
      ['-a', 'Terminal', '/tmp/dir'],
      { timeout: 5000 },
      expect.any(Function),
    )
  })

  it('opens Windows Terminal on Windows when available', async () => {
    vi.mocked(platform).mockReturnValue('win32')
    vi.mocked(which).mockImplementation(async (cmd) => (cmd === 'wt' ? 'C:\\Windows\\wt.exe' : null))
    mockExecFileSuccess()

    await openInTarget('C:\\dir', 'terminal')

    expect(execFile).toHaveBeenCalledWith('wt.exe', ['-d', 'C:\\dir'], { timeout: 5000 }, expect.any(Function))
  })

  it('falls back to cmd.exe start on Windows when Windows Terminal is absent', async () => {
    vi.mocked(platform).mockReturnValue('win32')
    vi.mocked(which).mockResolvedValue(null)
    mockExecFileSuccess()

    await openInTarget('C:\\dir', 'terminal')

    expect(execFile).toHaveBeenCalledWith(
      'cmd.exe',
      ['/c', 'start', 'cmd.exe'],
      { timeout: 5000, cwd: 'C:\\dir' },
      expect.any(Function),
    )
  })

  it('opens a Linux terminal emulator when one is installed', async () => {
    vi.mocked(platform).mockReturnValue('linux')
    vi.mocked(which).mockImplementation(async (cmd) => (cmd === 'gnome-terminal' ? '/usr/bin/gnome-terminal' : null))
    mockExecFileSuccess()

    await openInTarget('/tmp/dir', 'terminal')

    expect(execFile).toHaveBeenCalledWith(
      'gnome-terminal',
      [],
      { timeout: 5000, cwd: '/tmp/dir' },
      expect.any(Function),
    )
  })

  it('throws when no terminal emulator is installed on Linux', async () => {
    vi.mocked(platform).mockReturnValue('linux')
    vi.mocked(which).mockResolvedValue(null)

    await expect(openInTarget('/tmp/dir', 'terminal')).rejects.toThrow('No application found')
  })

  it('opens an editor through its CLI binary', async () => {
    vi.mocked(platform).mockReturnValue('linux')
    vi.mocked(which).mockImplementation(async (cmd) => (cmd === 'code' ? '/usr/bin/code' : null))
    mockExecFileSuccess()

    await openInTarget('/tmp/dir', 'vscode')

    expect(execFile).toHaveBeenCalledWith('/usr/bin/code', ['/tmp/dir'], { timeout: 5000 }, expect.any(Function))
  })

  it('opens a macOS editor through its app bundle when the CLI is missing', async () => {
    vi.mocked(platform).mockReturnValue('darwin')
    vi.mocked(which).mockResolvedValue(null)
    vi.mocked(access).mockImplementation(async (path) => {
      if (path === '/Applications/IntelliJ IDEA.app') return undefined
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    })
    mockExecFileSuccess()

    await openInTarget('/tmp/dir', 'intellij')

    expect(execFile).toHaveBeenCalledWith(
      'open',
      ['-a', 'IntelliJ IDEA', '/tmp/dir'],
      { timeout: 5000 },
      expect.any(Function),
    )
  })

  it('throws when the editor is not installed', async () => {
    vi.mocked(platform).mockReturnValue('darwin')
    vi.mocked(which).mockResolvedValue(null)

    await expect(openInTarget('/tmp/dir', 'intellij')).rejects.toThrow('No application found')
  })
})
