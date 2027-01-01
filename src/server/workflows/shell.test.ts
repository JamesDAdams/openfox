import { describe, expect, it } from 'vitest'
import { executeShellCommand } from './shell.js'

describe('executeShellCommand bounded capture', () => {
  it('truncates a huge stdout instead of accumulating it in memory', async () => {
    const before = process.memoryUsage().heapUsed
    const result = await executeShellCommand(
      `node -e "for (let i = 0; i < 300; i++) process.stdout.write('X'.repeat(1_000_000))"`,
      process.cwd(),
      30_000,
    )
    const after = process.memoryUsage().heapUsed

    expect(result.success).toBe(true)
    expect(result.stdout.length).toBeLessThan(5 * 1024 * 1024)
    expect(result.stdout).toContain('bytes of output omitted')
    expect(after - before).toBeLessThan(150 * 1024 * 1024)
  }, 60_000)

  it('keeps normal output intact', async () => {
    const result = await executeShellCommand('echo hello && echo world >&2', process.cwd(), 10_000)

    expect(result.success).toBe(true)
    expect(result.stdout).toContain('hello')
    expect(result.stderr).toContain('world')
  }, 20_000)
})
