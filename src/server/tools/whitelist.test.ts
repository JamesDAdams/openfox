import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdir, rm, symlink, writeFile, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { closeDatabase, initDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'
import { setSetting } from '../db/settings.js'
import { createProject } from '../db/projects.js'
import { createSession } from '../db/sessions.js'
import {
  expandTilde,
  getWhitelistPaths,
  getWhitelistRejectionMessage,
  isPathCovered,
  parseAllowedEntries,
  writeWhitelistSetting,
  evaluateWhitelistPathAccess,
} from './whitelist.js'
import { requestPathAccess, PathAccessDeniedError, clearAllowedPaths } from './path-security.js'
import {
  DEFAULT_WHITELIST_REJECTION_MESSAGE,
  WHITELIST_SETTING_KEYS,
  whitelistSettingKey,
} from '../../shared/danger-levels.js'

// Outside `tmpdir()` (an always-allowed root) so the sandbox check really
// flags these paths and the danger level evaluation is exercised.
const TEST_ROOT = join(homedir(), `.openfox-whitelist-test-${process.pid}`)

describe('built-in whitelist danger levels', () => {
  let projectId: string
  let sessionId: string
  let workdir: string
  let outsidePath: string
  let allowedRoot: string

  async function mkdirReal(name: string): Promise<string> {
    const dir = join(TEST_ROOT, name)
    await mkdir(dir, { recursive: true })
    return realpath(dir)
  }

  beforeEach(async () => {
    closeDatabase()
    const config = loadConfig()
    config.database.path = ':memory:'
    initDatabase(config)

    await rm(TEST_ROOT, { recursive: true, force: true })
    workdir = await mkdirReal('workdir')
    allowedRoot = await mkdirReal('allowed')
    // `tmpdir()` is an always-allowed root: pick a nonexistent path elsewhere so
    // the sandbox check flags it and the danger level is actually consulted.
    outsidePath = `/var/lib/openfox-whitelist-${crypto.randomUUID()}.txt`

    projectId = createProject('whitelist-project', workdir).id
    sessionId = createSession(projectId, workdir).id
  })

  afterEach(async () => {
    clearAllowedPaths(sessionId)
    closeDatabase()
    await rm(TEST_ROOT, { recursive: true, force: true })
  })

  describe('path helpers', () => {
    it('expands a leading tilde to the home directory', () => {
      expect(expandTilde('~')).toBe(homedir())
      expect(expandTilde('~/sub')).toBe(join(homedir(), 'sub'))
      expect(expandTilde('/absolute')).toBe('/absolute')
    })

    it('covers exact paths and subdirectories only', () => {
      expect(isPathCovered('/a/b', '/a/b')).toBe(true)
      expect(isPathCovered('/a/b/c', '/a/b')).toBe(true)
      expect(isPathCovered('/a/bc', '/a/b')).toBe(false)
    })

    it('parses entries ignoring blanks and comments, expanding tildes', () => {
      expect(parseAllowedEntries('  # comment\n\n/tmp/x\n~/y\n')).toEqual(['/tmp/x', join(homedir(), 'y')])
    })
  })

  describe('settings', () => {
    it('falls back to the global value when the project has none', () => {
      setSetting(whitelistSettingKey(WHITELIST_SETTING_KEYS.paths), JSON.stringify('/global/path'))
      expect(getWhitelistPaths(projectId)).toBe('/global/path')
      expect(getWhitelistPaths()).toBe('/global/path')
    })

    it('prefers the project-scoped value over the global one', () => {
      setSetting(whitelistSettingKey(WHITELIST_SETTING_KEYS.paths), JSON.stringify('/global/path'))
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, '/project/path', projectId)
      expect(getWhitelistPaths(projectId)).toBe('/project/path')
    })

    it('returns the default rejection message when none is configured', () => {
      expect(getWhitelistRejectionMessage(projectId)).toBe(DEFAULT_WHITELIST_REJECTION_MESSAGE)
    })
  })

  describe('evaluateWhitelistPathAccess', () => {
    it('returns undefined for danger levels it does not own', async () => {
      expect(await evaluateWhitelistPathAccess('normal', [outsidePath], projectId)).toBeUndefined()
      expect(await evaluateWhitelistPathAccess('custom-plugin-level', [outsidePath], projectId)).toBeUndefined()
    })

    it('allows a whitelisted path without confirmation in whitelist mode', async () => {
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)
      expect(await evaluateWhitelistPathAccess('whitelist', [join(allowedRoot, 'nested.txt')], projectId)).toEqual({
        action: 'allow',
      })
    })

    it('asks for confirmation for a non-whitelisted path in whitelist mode', async () => {
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)
      expect(await evaluateWhitelistPathAccess('whitelist', [outsidePath], projectId)).toEqual({ action: 'ask' })
    })

    it('denies with the configured message outside the whitelist in whitelist_only mode', async () => {
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.rejectionMessage, 'Forbidden outside the whitelist.', projectId)

      expect(await evaluateWhitelistPathAccess('whitelist_only', [outsidePath], projectId)).toEqual({
        action: 'deny',
        message: 'Forbidden outside the whitelist.',
      })
    })

    it('denies everything when no whitelist path is configured in whitelist_only mode', async () => {
      expect(await evaluateWhitelistPathAccess('whitelist_only', [outsidePath], projectId)).toEqual({
        action: 'deny',
        message: DEFAULT_WHITELIST_REJECTION_MESSAGE,
      })
    })

    it('matches a whitelist entry written through a symlink', async () => {
      const link = join(await realpath(tmpdir()), `whitelist-link-${crypto.randomUUID()}`)
      await symlink(allowedRoot, link)
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, link, projectId)
      const target = join(allowedRoot, 'file.txt')
      await writeFile(target, 'ok')

      expect(await evaluateWhitelistPathAccess('whitelist_only', [target], projectId)).toEqual({ action: 'allow' })
      await rm(link, { force: true })
    })
  })

  describe('requestPathAccess integration', () => {
    it('denies without emitting a confirmation event in whitelist_only mode', async () => {
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)
      const onEvent = vi.fn()

      await expect(
        requestPathAccess([outsidePath], workdir, sessionId, 'call-1', 'read_file', onEvent, 'whitelist_only'),
      ).rejects.toBeInstanceOf(PathAccessDeniedError)

      expect(onEvent).not.toHaveBeenCalled()
    })

    it('denies with the custom rejection message as the error message', async () => {
      const message = 'External access refused by policy.'
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.rejectionMessage, message, projectId)

      await expect(
        requestPathAccess([outsidePath], workdir, sessionId, 'call-2', 'read_file', vi.fn(), 'whitelist_only'),
      ).rejects.toThrow(message)
    })

    it('allows a whitelisted path without emitting a confirmation event in whitelist mode', async () => {
      const target = join(allowedRoot, 'nested.txt')
      await writeFile(target, 'ok')
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)
      const onEvent = vi.fn()

      await expect(
        requestPathAccess([target], workdir, sessionId, 'call-3', 'read_file', onEvent, 'whitelist'),
      ).resolves.toBeUndefined()

      expect(onEvent).not.toHaveBeenCalled()
    })

    it('still asks for confirmation outside the whitelist in whitelist mode', async () => {
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)
      const onEvent = vi.fn()

      void requestPathAccess([outsidePath], workdir, sessionId, 'call-4', 'read_file', onEvent, 'whitelist')
      await vi.waitFor(() => expect(onEvent).toHaveBeenCalled())
    })

    it('resolves the project from the session when the caller omits projectId', async () => {
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.rejectionMessage, 'Scoped refusal.', projectId)

      // projectId is intentionally not passed — the whitelist is project-scoped.
      await expect(
        requestPathAccess([outsidePath], workdir, sessionId, 'call-5', 'read_file', vi.fn(), 'whitelist_only'),
      ).rejects.toThrow('Scoped refusal.')
    })

    it('auto-denies outside the whitelist for sub-agents in whitelist_only mode', async () => {
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)

      await expect(
        requestPathAccess(
          [outsidePath],
          workdir,
          sessionId,
          'call-6',
          'read_file',
          vi.fn(),
          'whitelist_only',
          undefined,
          true,
        ),
      ).rejects.toBeInstanceOf(PathAccessDeniedError)
    })

    it('auto-allows a whitelisted path for sub-agents', async () => {
      const target = join(allowedRoot, 'sub.txt')
      await writeFile(target, 'ok')
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, allowedRoot, projectId)

      await expect(
        requestPathAccess(
          [target],
          workdir,
          sessionId,
          'call-7',
          'read_file',
          vi.fn(),
          'whitelist_only',
          undefined,
          true,
        ),
      ).resolves.toBeUndefined()
    })
  })
})
