import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import express from 'express'
import { createInstructionRoutes } from './instructions.js'

const mockGetAllInstructions = vi.fn()
const mockFindInstructionFiles = vi.fn()
vi.mock('../context/instructions.js', () => ({
  getAllInstructions: (...args: unknown[]) => mockGetAllInstructions(...args),
  findInstructionFiles: (...args: unknown[]) => mockFindInstructionFiles(...args),
}))

const mockGetProjectByWorkdir = vi.fn()
const mockUpdateProject = vi.fn()
vi.mock('../db/projects.js', () => ({
  getProjectByWorkdir: (...args: unknown[]) => mockGetProjectByWorkdir(...args),
  updateProject: (...args: unknown[]) => mockUpdateProject(...args),
}))

const mockGetSetting = vi.fn()
const mockSetSetting = vi.fn()
vi.mock('../db/settings.js', () => ({
  getSetting: (...args: unknown[]) => mockGetSetting(...args),
  setSetting: (...args: unknown[]) => mockSetSetting(...args),
  SETTINGS_KEYS: { GLOBAL_INSTRUCTIONS: 'global_instructions' },
}))

const mockWriteFile = vi.fn()
vi.mock('node:fs/promises', () => ({
  writeFile: (...args: unknown[]) => mockWriteFile(...args),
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
    mockFindInstructionFiles.mockResolvedValue([{ path: '/tmp/proj/AGENTS.md', source: 'agents-md' }])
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
      { path: '/tmp/proj/AGENTS.md', source: 'agents-md', content: '# Rules' },
      { path: 'Global Instructions', source: 'global', content: 'Be nice' },
    ])
  })

  it('returns only global instructions when no workdir is provided', async () => {
    const res = await fetch(`${baseUrl}/api/instructions`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { files: Array<{ path: string; source: string }> }
    expect(body.files).toEqual([{ path: 'Global Instructions', source: 'global', content: 'Be nice' }])
    expect(mockGetAllInstructions).not.toHaveBeenCalled()
  })

  it('returns an empty list when no global instructions are configured', async () => {
    mockGetSetting.mockReturnValue('')
    const res = await fetch(`${baseUrl}/api/instructions`)
    const body = (await res.json()) as { files: unknown[] }
    expect(body.files).toEqual([])
  })

  it('saves global instructions into the setting', async () => {
    const res = await fetch(`${baseUrl}/api/instructions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: 'Global Instructions', source: 'global', content: 'Be concise' }),
    })
    expect(res.status).toBe(200)
    expect(mockSetSetting).toHaveBeenCalledWith('global_instructions', 'Be concise')
  })

  it('saves project instructions on the project record', async () => {
    const res = await fetch(`${baseUrl}/api/instructions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: 'Project: P',
        source: 'project',
        content: 'Use tabs',
        workdir: '/tmp/proj',
      }),
    })
    expect(res.status).toBe(200)
    expect(mockUpdateProject).toHaveBeenCalledWith('p1', { customInstructions: 'Use tabs' })
  })

  it('rejects project instructions addressed to another project', async () => {
    const res = await fetch(`${baseUrl}/api/instructions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: 'Project: Other', source: 'project', content: 'x', workdir: '/tmp/proj' }),
    })
    expect(res.status).toBe(403)
    expect(mockUpdateProject).not.toHaveBeenCalled()
  })

  it('writes a known AGENTS.md file', async () => {
    const res = await fetch(`${baseUrl}/api/instructions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: '/tmp/proj/AGENTS.md',
        source: 'agents-md',
        content: '# New rules',
        workdir: '/tmp/proj',
      }),
    })
    expect(res.status).toBe(200)
    expect(mockWriteFile).toHaveBeenCalledWith('/tmp/proj/AGENTS.md', '# New rules', 'utf-8')
  })

  it('refuses to write a file that is not a discovered instruction file', async () => {
    const res = await fetch(`${baseUrl}/api/instructions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: '/etc/passwd',
        source: 'agents-md',
        content: 'x',
        workdir: '/tmp/proj',
      }),
    })
    expect(res.status).toBe(403)
    expect(mockWriteFile).not.toHaveBeenCalled()
  })
})
