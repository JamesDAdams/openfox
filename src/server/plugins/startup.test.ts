import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'

/**
 * Writes a plugin whose top-level await blocks until the gate file exists.
 * The gate is held closed by the test so "slow plugin" is deterministic: no
 * wall-clock threshold can turn machine load into either a false failure or a
 * masked regression.
 */
async function writeGatedPlugin(configDirectory: string, gatePath: string): Promise<void> {
  const dir = join(configDirectory, 'plugins', 'slow-startup-plugin')
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      name: 'slow-startup-plugin',
      version: '1.0.0',
      openfox: { apiVersion: 2, entry: 'index.js', displayName: 'Slow startup' },
    }),
  )
  await writeFile(
    join(dir, 'index.js'),
    `import { existsSync } from 'node:fs'
     while (!existsSync(${JSON.stringify(gatePath)})) {
       await new Promise((resolve) => setTimeout(resolve, 10))
     }
     export function register(registry) {
       registry.registerTool({ name: 'slow_tool', description: 'x', parameters: {}, execute: async () => ({ success: true }) })
     }`,
  )
}

describe('server startup with slow plugins', () => {
  let configDirectory: string
  let gatePath: string
  let previousTestDir: string | undefined
  let handle: { close: () => Promise<void>; start: (port?: number) => Promise<{ port: number }> } | undefined

  beforeEach(async () => {
    closeDatabase()
    previousTestDir = process.env['OPENFOX_TEST_DIR']
    process.env['OPENFOX_DB_PATH'] = ':memory:'
    process.env['OPENFOX_MOCK_LLM'] = 'true'
    configDirectory = await mkdtemp(join(tmpdir(), 'openfox-slow-plugin-'))
    process.env['OPENFOX_TEST_DIR'] = configDirectory
    gatePath = join(configDirectory, 'release-slow-plugin')
    await writeGatedPlugin(configDirectory, gatePath)
  })

  afterEach(async () => {
    if (handle) {
      await handle.close()
      handle = undefined
    }
    if (previousTestDir === undefined) delete process.env['OPENFOX_TEST_DIR']
    else process.env['OPENFOX_TEST_DIR'] = previousTestDir
    await rm(configDirectory, { recursive: true, force: true })
    closeDatabase()
  })

  // The body dynamically imports the whole server module; under full-suite CPU
  // load that import dominates and needs more than the default 15s timeout.
  it('listens before plugins finish loading and holds API calls until they are ready', async () => {
    const { createServerHandle } = await import('../index.js')
    const config = loadConfig()
    config.mode = 'test'
    config.database.path = ':memory:'

    // The gate stays closed: if startup awaited plugin loading, this call
    // would never resolve and the test would time out.
    const server = await createServerHandle(config)
    handle = server
    const { port } = await server.start(0)
    expect(existsSync(gatePath)).toBe(false)

    // /api/health answers immediately (not gated on plugins).
    const health = await fetch(`http://127.0.0.1:${port}/api/health`)
    expect(health.status).toBe(200)

    // Release the plugin: the plugin-backed endpoint then waits for loading
    // to settle and sees the plugin.
    await writeFile(gatePath, 'release')
    const diagnostics = (await fetch(`http://127.0.0.1:${port}/api/plugins/diagnostics`).then((r) => r.json())) as {
      diagnostics: Array<{ packageName: string; loaded: boolean }>
    }
    const plugin = diagnostics.diagnostics.find((d) => d.packageName === 'slow-startup-plugin')
    expect(plugin).toBeDefined()
    expect(plugin!.loaded).toBe(true)
  }, 60_000)
})
