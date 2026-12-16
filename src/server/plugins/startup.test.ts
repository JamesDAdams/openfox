import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'

const SLOW_PLUGIN_MS = 400

async function writeSlowPlugin(configDirectory: string): Promise<void> {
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
    `await new Promise((resolve) => setTimeout(resolve, ${SLOW_PLUGIN_MS}))
     export function register(registry) {
       registry.registerTool({ name: 'slow_tool', description: 'x', parameters: {}, execute: async () => ({ success: true }) })
     }`,
  )
}

describe('server startup with slow plugins', () => {
  let configDirectory: string
  let previousTestDir: string | undefined
  let handle: { close: () => Promise<void>; start: (port?: number) => Promise<{ port: number }> } | undefined

  beforeEach(async () => {
    closeDatabase()
    previousTestDir = process.env['OPENFOX_TEST_DIR']
    process.env['OPENFOX_DB_PATH'] = ':memory:'
    process.env['OPENFOX_MOCK_LLM'] = 'true'
    configDirectory = await mkdtemp(join(tmpdir(), 'openfox-slow-plugin-'))
    process.env['OPENFOX_TEST_DIR'] = configDirectory
    await writeSlowPlugin(configDirectory)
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

  it('listens before plugins finish loading and holds API calls until they are ready', async () => {
    const { createServerHandle } = await import('../index.js')
    const config = loadConfig()
    config.mode = 'test'
    config.database.path = ':memory:'

    const startedAt = Date.now()
    const server = await createServerHandle(config)
    handle = server
    const { port } = await server.start(0)
    const listeningAfter = Date.now() - startedAt

    // The slow plugin must not have delayed the HTTP listener.
    expect(listeningAfter).toBeLessThan(SLOW_PLUGIN_MS)

    // /api/health answers immediately (not gated on plugins).
    const healthStartedAt = Date.now()
    const health = await fetch(`http://127.0.0.1:${port}/api/health`)
    expect(health.status).toBe(200)
    expect(Date.now() - healthStartedAt).toBeLessThan(SLOW_PLUGIN_MS)

    // Plugin-backed endpoints answer once loading settles and see the plugin.
    const diagnostics = (await fetch(`http://127.0.0.1:${port}/api/plugins/diagnostics`).then((r) => r.json())) as {
      diagnostics: Array<{ packageName: string; loaded: boolean }>
    }
    const plugin = diagnostics.diagnostics.find((d) => d.packageName === 'slow-startup-plugin')
    expect(plugin).toBeDefined()
    expect(plugin!.loaded).toBe(true)
  })
})
