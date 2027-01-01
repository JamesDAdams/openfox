import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getDefaultLogLevel, logger, safeStringify, setLogLevel } from './logger.js'
import { setLogFile } from './log-file.js'

describe('logger', () => {
  const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {})
  const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

  beforeEach(() => {
    debugSpy.mockClear()
    infoSpy.mockClear()
    warnSpy.mockClear()
    errorSpy.mockClear()
  })

  afterEach(() => {
    setLogLevel('info')
    setLogFile(undefined)
  })

  it('uses mode defaults and respects log filtering', () => {
    expect(getDefaultLogLevel('development')).toBe('debug')
    expect(getDefaultLogLevel('production')).toBe('warn')

    setLogLevel(undefined, 'development')
    logger.debug('debug message', { scope: 'test' })
    expect(debugSpy).toHaveBeenCalledWith(expect.stringContaining('[DEBUG] debug message'))

    setLogLevel(undefined, 'production')
    logger.info('info hidden')
    logger.warn('warn shown')
    logger.error('error shown')
    expect(infoSpy).not.toHaveBeenCalled()
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[WARN] warn shown'))
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('[ERROR] error shown'))
  })

  it('safeStringify handles a circular context without throwing', () => {
    const context: Record<string, unknown> = { name: 'loop' }
    context['self'] = context

    const result = safeStringify(context)

    expect(result).toContain('[Circular]')
    expect(result).toContain('loop')
  })

  it('safeStringify handles BigInt values without throwing', () => {
    const result = safeStringify({ size: BigInt(42) })
    expect(result).toContain('"size":"42"')
  })

  it('logger never throws on an unserializable context', () => {
    const context: Record<string, unknown> = {}
    context['self'] = context
    context['big'] = BigInt(7)

    expect(() => logger.warn('circular context', context)).not.toThrow()
    expect(() => logger.error('bigint context', { big: BigInt(9) })).not.toThrow()
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[Circular]'))
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('"big":"9"'))
  })

  it('warn and error lines reach the crash log file whatever the console level', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'openfox-logger-'))
    const path = join(dir, 'openfox.log')
    setLogFile(path)
    setLogLevel('error')

    logger.warn('a warning to keep')
    logger.error('an error to keep')
    logger.debug('debug stays out')

    const content = await readFile(path, 'utf8')
    expect(content).toContain('a warning to keep')
    expect(content).toContain('an error to keep')
    expect(content).not.toContain('debug stays out')

    await rm(dir, { recursive: true, force: true })
  })

  it('a failing log file write never breaks the caller', () => {
    // A path under a regular file can never be created: the sink throws inside,
    // the logger swallows it.
    setLogFile('/dev/null/openfox.log')
    expect(() => logger.error('still fine')).not.toThrow()
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('still fine'))
  })
})
