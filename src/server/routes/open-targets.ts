import { Router } from 'express'
import { getProject } from '../db/projects.js'
import { serverT } from '../i18n.js'
import { listOpenTargets, openInTarget } from '../utils/openTargets.js'
import { isOpenTargetId, type OpenTarget } from '../../shared/open-targets.js'

export interface OpenTargetsResponse {
  targets: OpenTarget[]
}

export function createOpenTargetRoutes(): Router {
  const router = Router()

  router.get('/projects/:id/open-targets', async (req, res) => {
    const project = getProject(req.params.id)
    if (!project) {
      return res.status(404).json({ error: serverT({ en: 'Project not found', fr: 'Projet introuvable' }) })
    }
    const response: OpenTargetsResponse = { targets: await listOpenTargets() }
    res.json(response)
  })

  router.post('/projects/:id/open-in', async (req, res) => {
    const target = (req.body as { target?: unknown } | undefined)?.target
    if (!isOpenTargetId(target)) {
      return res.status(400).json({ error: serverT({ en: 'Invalid open target', fr: 'Cible d’ouverture invalide' }) })
    }
    const project = getProject(req.params.id)
    if (!project) {
      return res.status(404).json({ error: serverT({ en: 'Project not found', fr: 'Projet introuvable' }) })
    }
    try {
      await openInTarget(project.workdir, target)
      res.json({ success: true })
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : serverT({ en: 'Failed to open project', fr: 'Échec de l’ouverture du projet' }),
      })
    }
  })

  return router
}
