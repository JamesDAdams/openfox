import { Router } from 'express'
import { getAllInstructions } from '../context/instructions.js'
import { getProjectByWorkdir } from '../db/projects.js'
import { getSetting, SETTINGS_KEYS } from '../db/settings.js'

export interface InstructionFileEntry {
  path: string
  source: 'agents-md' | 'global' | 'project'
}

export interface InstructionsResponse {
  files: InstructionFileEntry[]
}

export function createInstructionRoutes(): Router {
  const router = Router()

  router.get('/instructions', async (req, res) => {
    const workdir =
      typeof req.query['workdir'] === 'string' && req.query['workdir'].trim() ? req.query['workdir'].trim() : undefined
    const files: InstructionFileEntry[] = []

    if (workdir) {
      const project = getProjectByWorkdir(workdir)
      try {
        const loaded = await getAllInstructions(workdir, project?.id ?? '')
        for (const file of loaded.files) {
          files.push({ path: file.path, source: file.source })
        }
      } catch {
        // Unreadable workdir: still answer with what can be listed below.
      }
    } else if (getSetting(SETTINGS_KEYS.GLOBAL_INSTRUCTIONS)) {
      files.push({ path: 'Global Instructions', source: 'global' })
    }

    res.json({ files } satisfies InstructionsResponse)
  })

  return router
}
