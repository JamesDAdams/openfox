import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendToLogFile, getLogFilePath, readLogTail, setLogFile, MAX_LOG_BYTES } from './log-file.js'

describe('log-file', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'openfox-log-file-'))
  })

  afterEach(async () => {
    setLogFile(undefined)
    await rm(dir, { recursive: true, force: true })
  })

  it('creates the directory and appends lines with a trailing newline', async () => {
    const path = join(dir, 'nested', 'openfox.log')
    setLogFile(path)

    appendToLogFile('first line')
    appendToLogFile('second line\n')

    const content = await readFile(path, 'utf8')
    expect(content).toBe('first line\nsecond line\n')
    expect(getLogFilePath()).toBe(path)
  })

  it('is a no-op when no file is configured', () => {
    setLogFile(undefined)
    expect(() => appendToLogFile('dropped')).not.toThrow()
  })

  it('rotates when the file exceeds the byte cap and keeps MAX_LOG_FILES-1 archives', async () => {
    const path = join(dir, 'openfox.log')
    setLogFile(path, { maxBytes: 64 })

    for (let i = 0; i < 40; i++) {
      appendToLogFile(`line-${i}-${'x'.repeat(10)}`)
    }

    expect(existsSync(path)).toBe(true)
    expect(existsSync(`${path}.1`)).toBe(true)
    expect(existsSync(`${path}.2`)).toBe(true)
    expect(existsSync(`${path}.3`)).toBe(false)

    const live = await stat(path)
    expect(live.size).toBeLessThanOrEqual(128)
  })

  it('defaults to a 5 MB cap', () => {
    expect(MAX_LOG_BYTES).toBe(5 * 1024 * 1024)
  })

  it('readLogTail returns the last non-empty lines', async () => {
    const path = join(dir, 'openfox.log')
    setLogFile(path)
    appendToLogFile('one')
    appendToLogFile('')
    appendToLogFile('two')
    appendToLogFile('three')

    expect(readLogTail(4096, 2)).toEqual(['two', 'three'])
  })

  it('readLogTail tolerates a missing file', async () => {
    setLogFile(join(dir, 'missing.log'))
    expect(readLogTail()).toEqual([])
  })

  it('starts counting from the existing file size, so a restart keeps rotating', async () => {
    const path = join(dir, 'openfox.log')
    await writeFile(path, 'x'.repeat(60))
    setLogFile(path, { maxBytes: 64 })

    appendToLogFile('y'.repeat(20))

    const content = await readFile(path, 'utf8')
    expect(content).toBe(`${'y'.repeat(20)}\n`)
    expect(existsSync(`${path}.1`)).toBe(true)
  })
})
