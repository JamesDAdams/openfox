import { Router, type Request, type Response } from 'express'
import { getProject } from '../db/projects.js'
import { WHITELIST_SETTING_KEYS } from '../../shared/danger-levels.js'
import { getWhitelistPaths, getWhitelistRejectionMessage, writeWhitelistSetting } from '../tools/whitelist.js'

function projectIdFromQuery(req: Request): string | undefined {
  const raw = req.query['projectId']
  if (typeof raw !== 'string' || raw === '') return undefined
  return getProject(raw) ? raw : undefined
}

/**
 * Whitelist configuration of a project (or the global fallback): the external
 * paths agents may reach without confirmation, and the AI-facing message
 * returned in `whitelist_only` mode.
 *
 * Stored as core settings so the values no longer depend on a plugin.
 */
export function createWhitelistRoutes(): Router {
  const router = Router()

  router.get('/whitelist', (req: Request, res: Response) => {
    const projectId = projectIdFromQuery(req)
    res.json({
      paths: getWhitelistPaths(projectId),
      rejectionMessage: getWhitelistRejectionMessage(projectId),
    })
  })

  router.put('/whitelist', (req: Request, res: Response) => {
    const projectId = projectIdFromQuery(req)
    const { paths, rejectionMessage } = req.body as { paths?: unknown; rejectionMessage?: unknown }

    if (paths !== undefined && typeof paths !== 'string') {
      return res.status(400).json({ error: 'paths must be a string' })
    }
    if (rejectionMessage !== undefined && typeof rejectionMessage !== 'string') {
      return res.status(400).json({ error: 'rejectionMessage must be a string' })
    }

    if (typeof paths === 'string') {
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.paths, paths, projectId)
    }
    if (typeof rejectionMessage === 'string') {
      writeWhitelistSetting(WHITELIST_SETTING_KEYS.rejectionMessage, rejectionMessage, projectId)
    }

    res.json({
      paths: getWhitelistPaths(projectId),
      rejectionMessage: getWhitelistRejectionMessage(projectId),
    })
  })

  return router
}
