import { Router } from 'express'
import { writeFile } from 'node:fs/promises'
import { findInstructionFiles, getAllInstructions } from '../context/instructions.js'
import { getProjectByWorkdir, updateProject } from '../db/projects.js'
import { getSetting, setSetting, SETTINGS_KEYS } from '../db/settings.js'
import { serverT } from '../i18n.js'

export interface InstructionFileEntry {
  path: string
  source: 'agents-md' | 'global' | 'project'
  content: string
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
          files.push({ path: file.path, source: file.source, content: file.content ?? '' })
        }
      } catch {
        // Unreadable workdir: still answer with what can be listed below.
      }
    } else {
      const globalInstructions = getSetting(SETTINGS_KEYS.GLOBAL_INSTRUCTIONS)
      if (globalInstructions) {
        files.push({ path: 'Global Instructions', source: 'global', content: globalInstructions })
      }
    }

    res.json({ files } satisfies InstructionsResponse)
  })

  router.put('/instructions', async (req, res) => {
    const { path, source, content, workdir } = (req.body ?? {}) as {
      path?: unknown
      source?: unknown
      content?: unknown
      workdir?: unknown
    }
    if (typeof path !== 'string' || typeof source !== 'string' || typeof content !== 'string') {
      return res
        .status(400)
        .json({ error: serverT({ en: 'path, source and content are required', fr: 'path, source et content requis' }) })
    }
    const wd = typeof workdir === 'string' && workdir.trim() ? workdir.trim() : undefined

    if (source === 'global') {
      setSetting(SETTINGS_KEYS.GLOBAL_INSTRUCTIONS, content)
      return res.json({ success: true })
    }

    if (!wd) {
      return res.status(400).json({ error: serverT({ en: 'workdir is required', fr: 'workdir est requis' }) })
    }

    if (source === 'project') {
      const project = getProjectByWorkdir(wd)
      if (!project) {
        return res.status(404).json({ error: serverT({ en: 'Project not found', fr: 'Projet introuvable' }) })
      }
      if (path !== `Project: ${project.name}`) {
        return res.status(403).json({
          error: serverT({
            en: 'These instructions are managed by their own section',
            fr: 'Ces instructions sont gérées par leur propre section',
          }),
        })
      }
      updateProject(project.id, { customInstructions: content })
      return res.json({ success: true })
    }

    const known = (await findInstructionFiles(wd)).some((file) => file.path === path)
    if (!known) {
      return res
        .status(403)
        .json({ error: serverT({ en: 'Not an instruction file', fr: 'Fichier d’instructions inconnu' }) })
    }
    await writeFile(path, content, 'utf-8')
    res.json({ success: true })
  })

  return router
}
