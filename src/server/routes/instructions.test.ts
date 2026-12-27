import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import express from 'express'
import { createInstructionRoutes } from './instructions.js'

const mockGetAllInstructions = vi.fn()
vi.mock('../context/instructions.js', () => ({
  getAllInstructions: (...args: unknown[]) => mockGetAllInstructions(...args),
}))

const mockGetProjectByWorkdir = vi.fn()
vi.mock('../db/projects.js', () => ({
  getProjectByWorkdir: (...args: unknown[]) => mockGetProjectByWorkdir(...args),
}))

const mockGetSetting = vi.fn()
vi.mock('../db/settings.js', () => ({
  getSetting: (...args: unknown[]) => mockGetSetting(...args),
  SETTINGS_KEYS: { GLOBAL_INSTRUCTIONS: 'global_instructions' },
}))

describe('Instruction routes', () => {
  let app: express.Express
  let server: ReturnType<typeof app.listen>
  let baseUrl: string

  beforeEach(async () => {
    mockGetAllInstructions.mockResolvedValue({
      content: '',
      files: [
        { path: '/tmp/proj/AGENTS.md', source: 'agents-md', content: '# Rules' },
        { path: 'Global Instructions', source: 'global', content: 'Be nice' },
      ],
    })
    mockGetProjectByWorkdir.mockReturnValue({ id: 'p1', name: 'P', workdir: '/tmp/proj' })
    mockGetSetting.mockReturnValue('Be nice')

    app = express()
    app.use(express.json())
    app.use('/api', createInstructionRoutes())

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

  it('lists instruction files scoped to the given workdir', async () => {
    const res = await fetch(`${baseUrl}/api/instructions?workdir=${encodeURIComponent('/tmp/proj')}`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { files: Array<{ path: string; source: string }> }
    expect(body.files).toEqual([
      { path: '/tmp/proj/AGENTS.md', source: 'agents-md' },
      { path: 'Global Instructions', source: 'global' },
    ])
  })

  it('returns only global instructions when no workdir is provided', async () => {
    const res = await fetch(`${baseUrl}/api/instructions`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { files: Array<{ path: string; source: string }> }
    expect(body.files).toEqual([{ path: 'Global Instructions', source: 'global' }])
    expect(mockGetAllInstructions).not.toHaveBeenCalled()
  })

  it('returns an empty list when no global instructions are configured', async () => {
    mockGetSetting.mockReturnValue('')
    const res = await fetch(`${baseUrl}/api/instructions`)
    const body = (await res.json()) as { files: unknown[] }
    expect(body.files).toEqual([])
  })
})
