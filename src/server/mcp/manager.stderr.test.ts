import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { McpManager } from './manager.js'

/**
 * A minimal MCP stdio server that floods stderr (well past the OS pipe buffer)
 * before answering tools/list. With a piped-and-unread stderr the child blocks
 * writing once the pipe fills and never answers — the deadlock this guards
 * against.
 */
const CHATTY_SERVER = `
const tools = [{ name: 'ping', description: 'pong', inputSchema: { type: 'object', properties: {} } }]
const NOISE = 'e'.repeat(1024)
for (let i = 0; i < 512; i++) process.stderr.write(NOISE + '\\n')

let buffer = ''
process.stdin.on('data', (chunk) => {
  buffer += chunk.toString()
  let idx
  while ((idx = buffer.indexOf('\\n')) !== -1) {
    const line = buffer.slice(0, idx)
    buffer = buffer.slice(idx + 1)
    if (!line.trim()) continue
    let msg
    try { msg = JSON.parse(line) } catch { continue }
    if (msg.method === 'initialize') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0', id: msg.id,
        result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'chatty', version: '1.0.0' } },
      }) + '\\n')
    } else if (msg.method === 'tools/list') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools } }) + '\\n')
    }
  }
})
`

describe('MCP stdio stderr handling', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'openfox-chatty-mcp-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('connects and lists tools from a server that writes far more than a pipe buffer to stderr', async () => {
    const script = join(dir, 'chatty-server.mjs')
    await writeFile(script, CHATTY_SERVER)

    const manager = new McpManager()
    await manager.addServer('chatty', {
      transport: 'stdio',
      command: process.execPath,
      args: [script],
      timeout: 10,
    })

    const server = manager.getServer('chatty')
    expect(server).toBeDefined()
    expect(server!.status).toBe('connected')
    expect(server!.tools.map((t) => t.name)).toEqual(['ping'])

    await manager.disconnectAll()
  }, 20_000)
})
