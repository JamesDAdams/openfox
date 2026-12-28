import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPlugins } from './loader.js'
import { PluginRegistry } from './registry.js'

async function writePlugin(
  configDirectory: string,
  name: string,
  options: { body?: string; topLevelAwait?: string } = {},
): Promise<void> {
  const dir = join(configDirectory, 'plugins', name)
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({ name, version: '1.0.0', openfox: { apiVersion: 2, entry: 'index.js' } }),
  )
  const body = options.body ?? ''
  await writeFile(
    join(dir, 'index.js'),
    `${options.topLevelAwait ?? ''}\nexport function register(registry) { ${body} }`,
  )
}

function makeRegistry(configDirectory: string): PluginRegistry {
  return new PluginRegistry({ mode: 'production', configDirectory })
}

describe('loadPlugins', () => {
  let configDirectory: string

  beforeEach(async () => {
    configDirectory = await mkdtemp(join(tmpdir(), 'openfox-plugin-loader-'))
    vi.clearAllMocks()
  })

  afterEach(async () => {
    await rm(configDirectory, { recursive: true, force: true })
  })

  it('imports plugin entry modules concurrently', async () => {
    // Each entry waits until both imports have started. Sequential importing
    // would deadlock — the gate only opens when concurrency is real.
    const gate = `
      const started = globalThis.__loaderTestGate ??= { count: 0, resolve: null }
      started.count++
      if (started.count >= 2) started.resolve?.()
      else await Promise.race([
        new Promise((resolve) => { started.resolve = resolve }),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ])
    `
    await writePlugin(configDirectory, 'slow-a', { topLevelAwait: gate })
    await writePlugin(configDirectory, 'slow-b', { topLevelAwait: gate })

    const registry = makeRegistry(configDirectory)
    const diagnostics = await loadPlugins({ registry, configDirectory })

    expect(diagnostics.every((d) => d.loaded)).toBe(true)
    expect(diagnostics).toHaveLength(2)
    expect((globalThis as { __loaderTestGate?: { count: number } }).__loaderTestGate?.count).toBe(2)
  })

  it('keeps loading other plugins when one throws while registering', async () => {
    await writePlugin(configDirectory, 'broken', { body: `throw new Error('boom')` })
    await writePlugin(configDirectory, 'healthy', {
      body: `registry.registerTool({ name: 'healthy_tool', description: 'x', parameters: {}, execute: async () => ({ success: true }) });`,
    })

    const registry = makeRegistry(configDirectory)
    const diagnostics = await loadPlugins({ registry, configDirectory })

    const broken = diagnostics.find((d) => d.packageName === 'broken')!
    const healthy = diagnostics.find((d) => d.packageName === 'healthy')!
    expect(broken.loaded).toBe(false)
    expect(broken.error).toContain('boom')
    expect(healthy.loaded).toBe(true)
    expect(registry.getTools()).toHaveLength(1)
  })

  it('reports a broken import as a load error instead of failing the load', async () => {
    const dir = join(configDirectory, 'plugins', 'missing-entry')
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({ name: 'missing-entry', version: '1.0.0', openfox: { apiVersion: 2, entry: 'index.js' } }),
    )

    const registry = makeRegistry(configDirectory)
    const diagnostics = await loadPlugins({ registry, configDirectory })

    const diagnostic = diagnostics.find((d) => d.packageName === 'missing-entry')!
    expect(diagnostic.loaded).toBe(false)
    expect(diagnostic.error).toContain('Plugin entry not found: index.js')
  })
})
