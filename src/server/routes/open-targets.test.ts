import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import express from 'express'
import { createOpenTargetRoutes } from './open-targets.js'

const mockGetProject = vi.fn()
vi.mock('../db/projects.js', () => ({ getProject: (...args: unknown[]) => mockGetProject(...args) }))

const mockListOpenTargets = vi.fn()
const mockOpenInTarget = vi.fn()
vi.mock('../utils/openTargets.js', () => ({
  listOpenTargets: (...args: unknown[]) => mockListOpenTargets(...args),
  openInTarget: (...args: unknown[]) => mockOpenInTarget(...args),
}))
vi.mock('../i18n.js', () => ({ serverT: (tx: { en: string; fr: string }) => tx.en }))

describe('Open target routes', () => {
  let app: express.Express
  let server: ReturnType<typeof app.listen>
  let baseUrl: string

  beforeEach(async () => {
    mockGetProject.mockReturnValue({ id: 'p1', name: 'P', workdir: '/tmp/proj' })
    mockListOpenTargets.mockResolvedValue([
      { id: 'folder', label: 'Finder', available: true },
      { id: 'vscode', label: 'VS Code', available: true },
    ])
    mockOpenInTarget.mockResolvedValue(undefined)

    app = express()
    app.use(express.json())
    app.use('/api', createOpenTargetRoutes())

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://localhost:${(server.address() as { port: number }).port}`
        resolve()
      })
      server.on('listening', resolve)
    })
  })

  afterEach(() => {
    server?.close()
    vi.clearAllMocks()
  })

  it('GET /api/projects/:id/open-targets returns the detected targets', async () => {
    const res = await fetch(`${baseUrl}/api/projects/p1/open-targets`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { targets: Array<{ id: string; available: boolean }> }
    expect(body.targets.map((t) => t.id)).toEqual(['folder', 'vscode'])
  })

  it('GET /api/projects/:id/open-targets returns 404 for an unknown project', async () => {
    mockGetProject.mockReturnValue(null)
    const res = await fetch(`${baseUrl}/api/projects/nope/open-targets`)
    expect(res.status).toBe(404)
  })

  it('POST /api/projects/:id/open-in opens the project in the requested target', async () => {
    const res = await fetch(`${baseUrl}/api/projects/p1/open-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'vscode' }),
    })
    expect(res.status).toBe(200)
    expect(mockOpenInTarget).toHaveBeenCalledWith('/tmp/proj', 'vscode')
  })

  it('POST /api/projects/:id/open-in rejects an invalid target with 400', async () => {
    const res = await fetch(`${baseUrl}/api/projects/p1/open-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'not-a-target' }),
    })
    expect(res.status).toBe(400)
    expect(mockOpenInTarget).not.toHaveBeenCalled()
  })

  it('POST /api/projects/:id/open-in returns 404 for an unknown project', async () => {
    mockGetProject.mockReturnValue(null)
    const res = await fetch(`${baseUrl}/api/projects/nope/open-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'folder' }),
    })
    expect(res.status).toBe(404)
  })

  it('POST /api/projects/:id/open-in returns 500 when the launch fails', async () => {
    mockOpenInTarget.mockRejectedValue(new Error('boom'))
    const res = await fetch(`${baseUrl}/api/projects/p1/open-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'folder' }),
    })
    expect(res.status).toBe(500)
    const body = (await res.json()) as { error: string }
    expect(body.error).toBe('boom')
  })
})
