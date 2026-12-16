// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import express from 'express'
import type { AddressInfo } from 'node:net'
import { closeDatabase, initDatabase } from '../db/index.js'
import { loadConfig } from '../config.js'
import { createProject } from '../db/projects.js'
import { createWhitelistRoutes } from './whitelist.js'
import { getWhitelistPaths, writeWhitelistSetting } from '../tools/whitelist.js'
import { WHITELIST_SETTING_KEYS } from '../../shared/danger-levels.js'

async function request(
  server: ReturnType<express.Express['listen']>,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const { port } = server.address() as AddressInfo
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

describe('whitelist routes', () => {
  let server: ReturnType<express.Express['listen']>
  let projectId: string

  beforeEach(async () => {
    closeDatabase()
    const config = loadConfig()
    config.database.path = ':memory:'
    initDatabase(config)

    projectId = createProject('whitelist-routes-project', '/tmp/whitelist-routes-project').id

    const app = express()
    app.use(express.json())
    app.use('/api', createWhitelistRoutes())
    server = app.listen(0)
  })

  afterEach(() => {
    server.close()
    closeDatabase()
  })

  it('returns empty paths and the default rejection message when nothing is configured', async () => {
    const { status, json } = await request(server, 'GET', '/api/whitelist')
    expect(status).toBe(200)
    expect(json['paths']).toBe('')
    expect(String(json['rejectionMessage'])).toContain('Access to this document outside the project is denied')
  })

  it('saves and reads project-scoped whitelist settings', async () => {
    const put = await request(server, 'PUT', `/api/whitelist?projectId=${projectId}`, {
      paths: '/tmp/allowed-a\n/tmp/allowed-b',
      rejectionMessage: 'Nope, outside the whitelist.',
    })
    expect(put.status).toBe(200)
    expect(put.json['paths']).toBe('/tmp/allowed-a\n/tmp/allowed-b')

    const get = await request(server, 'GET', `/api/whitelist?projectId=${projectId}`)
    expect(get.status).toBe(200)
    expect(get.json['paths']).toBe('/tmp/allowed-a\n/tmp/allowed-b')
    expect(get.json['rejectionMessage']).toBe('Nope, outside the whitelist.')
  })

  it('falls back to the global value when the project has none', async () => {
    writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, '/global/only')
    const { json } = await request(server, 'GET', `/api/whitelist?projectId=${projectId}`)
    expect(json['paths']).toBe('/global/only')
  })

  it('rejects non-string payloads', async () => {
    const { status } = await request(server, 'PUT', '/api/whitelist', { paths: 42 })
    expect(status).toBe(400)
  })

  it('ignores an unknown project id and writes globally', async () => {
    const put = await request(server, 'PUT', '/api/whitelist?projectId=does-not-exist', { paths: '/tmp/x' })
    expect(put.status).toBe(200)
    expect(getWhitelistPaths()).toBe('/tmp/x')
  })
})
