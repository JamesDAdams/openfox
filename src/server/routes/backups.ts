import { Router } from 'express'
import type { Request, Response } from 'express'
import {
  createBackup,
  listBackups,
  restoreBackup,
  deleteBackup,
  pruneBackupsToRetention,
  retentionLimit,
  getBackupsDir,
} from '../backup/index.js'
import { measureStorageUsage, pruneOldSessions } from '../backup/storage.js'
import {
  PRUNE_CONFIRMATION_HEADER,
  consumePruneConfirmation,
  issuePruneConfirmation,
} from '../backup/prune-confirmation.js'
import { AGENT_ORIGIN_HEADER } from '../backup/prune-guard.js'
import { listSessions } from '../db/sessions.js'
import { PRUNE_CALLER_SESSION_HEADER, STORAGE_PRUNE_MIN_RETENTION_DAYS } from '../../shared/storage.js'
import { serverT } from '../i18n.js'
import { logger } from '../utils/logger.js'
import type { DatabaseRouteOptions } from '../types/route-options.js'

export interface BackupRoutesOptions extends DatabaseRouteOptions {
  /** Where backups live; defaults to the mode-derived data dir (tests override it). */
  backupsDir?: string | undefined
  /** Backup creation, injected so tests can simulate a failing backup. */
  backup?: typeof createBackup | undefined
  /** Lists sessions eligible for pruning; defaults to the DB listing. */
  listSessions?: (() => { id: string; isRunning: boolean; updatedAt: string }[]) | undefined
  /** Deletes a session (events, snapshots, DB row) — injected by the server. */
  deleteSession?: ((sessionId: string) => void) | undefined
  /** Notifies connected clients that sessions disappeared. */
  onSessionsDeleted?: ((sessionIds: string[]) => void) | undefined
  /** Sessions with a live agent turn right now — never prunable. */
  getActiveTurnSessionIds?: (() => string[]) | undefined
  /** Runs the post-delete disk reclaim; injected so tests can assert it is deferred. */
  scheduleReclaim?: ((reclaim: () => void) => void) | undefined
}

/**
 * True when the request comes from an agent tool/shell. The prune endpoints are
 * operator-only: an agent must never be able to delete conversations, least of
 * all its own.
 */
export function isAgentOrigin(req: Request): boolean {
  const value = req.headers[AGENT_ORIGIN_HEADER]
  if (typeof value === 'string' && value.length > 0) return true
  return Array.isArray(value) && value.length > 0
}

/** Answers 403 (and returns true) when an agent tool tries to reach the prune flow. */
function rejectAgentOrigin(req: Request, res: Response): boolean {
  if (!isAgentOrigin(req)) return false
  res.status(403).json({
    error: serverT({
      en: 'Storage pruning is reserved to the operator',
      fr: 'La libération de stockage est réservée à l’opérateur',
    }),
  })
  return true
}

async function requireAuth(req: Request, res: Response, opts: BackupRoutesOptions): Promise<boolean> {
  if (opts.requireAuth) {
    const authorized = await opts.requireAuth(req)
    if (!authorized) {
      res.status(401).json({ error: serverT({ en: 'Unauthorized', fr: 'Non autorisé' }) })
      return false
    }
  }
  return true
}

const INVALID_ID_PREFIX = 'Invalid backup id'

/** Map a backup-id rejection to 400 and anything else to a logged 500. */
function failBackupRequest(res: Response, err: unknown, action: string, fallback: string): void {
  const message = err instanceof Error ? err.message : String(err)
  if (message.startsWith(INVALID_ID_PREFIX)) {
    res.status(400).json({ error: message })
    return
  }
  logger.error(`Failed to ${action} backup`, { error: message })
  res.status(500).json({ error: err instanceof Error ? err.message : fallback })
}

function readBackupId(req: Request, res: Response): string | undefined {
  const raw = req.params['id']
  const id = typeof raw === 'string' && raw.length > 0 ? raw : undefined
  if (!id) {
    res.status(400).json({ error: serverT({ en: 'Backup ID required', fr: 'Identifiant de sauvegarde requis' }) })
    return undefined
  }
  return id
}

export function createBackupRoutes(options: BackupRoutesOptions = {}): Router {
  const router = Router()

  router.get('/', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return
    try {
      const limit = retentionLimit(options.databasePath)
      let backups = await listBackups({ mode: options.mode, backupsDir: options.backupsDir })
      if (backups.length > limit) {
        await pruneBackupsToRetention({
          backupsDir: options.backupsDir ?? getBackupsDir(options.mode ?? 'production'),
          databasePath: options.databasePath,
        })
        backups = await listBackups({ mode: options.mode, backupsDir: options.backupsDir })
      }
      res.json({ backups })
    } catch (err) {
      logger.error('Failed to list backups', { error: err instanceof Error ? err.message : String(err) })
      res
        .status(500)
        .json({ error: serverT({ en: 'Failed to list backups', fr: 'Échec de la récupération des sauvegardes' }) })
    }
  })

  router.post('/', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'manual'
      const channel = typeof req.body?.channel === 'string' ? req.body.channel : undefined
      const db = options.getDb ? (options.getDb() ?? undefined) : undefined

      const backup = await createBackup({
        mode: options.mode,
        databasePath: options.databasePath,
        configPath: options.configPath,
        db,
        reason,
        channel,
      })

      res.status(201).json({ success: true, backup })
    } catch (err) {
      logger.error('Failed to create backup', { error: err instanceof Error ? err.message : String(err) })
      res
        .status(500)
        .json({ error: serverT({ en: 'Failed to create backup', fr: 'Échec de la création de la sauvegarde' }) })
    }
  })

  router.get('/storage', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return
    try {
      const db = options.getDb ? (options.getDb() ?? undefined) : undefined
      const usage = await measureStorageUsage({
        mode: options.mode,
        databasePath: options.databasePath,
        db,
      })
      res.json(usage)
    } catch (err) {
      logger.error('Failed to measure storage usage', { error: err instanceof Error ? err.message : String(err) })
      res.status(500).json({
        error: serverT({ en: 'Failed to measure storage usage', fr: 'Échec de la mesure de l’espace occupé' }),
      })
    }
  })

  router.post('/storage/prune/confirmation', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return
    if (rejectAgentOrigin(req, res)) return
    res.json(issuePruneConfirmation())
  })

  router.post('/storage/prune', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return
    if (rejectAgentOrigin(req, res)) return
    const confirmationRaw = req.headers[PRUNE_CONFIRMATION_HEADER]
    const confirmation = Array.isArray(confirmationRaw) ? confirmationRaw[0] : confirmationRaw
    if (!confirmation || !consumePruneConfirmation(confirmation)) {
      res.status(403).json({
        error: serverT({
          en: 'A valid prune confirmation is required',
          fr: 'Une confirmation de suppression valide est requise',
        }),
      })
      return
    }
    const raw = req.body?.olderThanDays
    const olderThanDays = typeof raw === 'number' ? raw : Number(raw)
    if (!Number.isInteger(olderThanDays) || olderThanDays < STORAGE_PRUNE_MIN_RETENTION_DAYS) {
      res.status(400).json({
        error: serverT(
          {
            en: 'olderThanDays must be an integer of at least {{min}} days',
            fr: 'olderThanDays doit être un entier d’au moins {{min}} jours',
          },
          { min: STORAGE_PRUNE_MIN_RETENTION_DAYS },
        ),
      })
      return
    }
    if (!options.deleteSession) {
      res.status(500).json({
        error: serverT({ en: 'Session deletion is unavailable', fr: 'La suppression de sessions est indisponible' }),
      })
      return
    }
    const deleteSession = options.deleteSession

    try {
      let backupId: string | null = null
      try {
        const db = options.getDb ? (options.getDb() ?? undefined) : undefined
        const runBackup = options.backup ?? createBackup
        const backup = await runBackup({
          mode: options.mode,
          backupsDir: options.backupsDir,
          databasePath: options.databasePath,
          configPath: options.configPath,
          db,
          reason: 'pre-prune',
        })
        backupId = backup.id
      } catch (err) {
        logger.error('Aborting prune: backup failed', { error: err instanceof Error ? err.message : String(err) })
        res.status(500).json({
          error: serverT({
            en: 'Aborted: could not back up before pruning',
            fr: 'Annulé : impossible de sauvegarder avant la suppression',
          }),
        })
        return
      }

      const callerRaw = req.headers[PRUNE_CALLER_SESSION_HEADER]
      const callerSessionId = Array.isArray(callerRaw) ? callerRaw[0] : callerRaw
      const protectedSessionIds = new Set<string>()
      if (callerSessionId) protectedSessionIds.add(callerSessionId)
      for (const id of options.getActiveTurnSessionIds?.() ?? []) protectedSessionIds.add(id)

      const sessions = options.listSessions ? options.listSessions() : listSessions()
      const result = await pruneOldSessions(olderThanDays, {
        mode: options.mode,
        databasePath: options.databasePath,
        db: options.getDb ? (options.getDb() ?? null) : null,
        sessions,
        protectedSessionIds,
        scheduleReclaim: options.scheduleReclaim,
        deleteSession: (sessionId) => {
          deleteSession(sessionId)
        },
      })
      if (result.deletedSessionIds.length > 0) {
        logger.info('Pruned old conversations', {
          olderThanDays,
          deletedSessionIds: result.deletedSessionIds,
          keptSessionIds: result.keptSessionIds,
          backupId,
        })
        options.onSessionsDeleted?.(result.deletedSessionIds)
      }
      res.json({ ...result, backupId })
    } catch (err) {
      logger.error('Failed to prune old sessions', { error: err instanceof Error ? err.message : String(err) })
      res.status(500).json({
        error: serverT({ en: 'Failed to prune old sessions', fr: 'Échec de la suppression des anciennes sessions' }),
      })
    }
  })

  router.post('/:id/restore', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return
    const id = readBackupId(req, res)
    if (!id) return

    try {
      const result = await restoreBackup(id, {
        mode: options.mode,
        databasePath: options.databasePath,
        configPath: options.configPath,
        deferDatabase: true,
      })
      res.json(result)
    } catch (err) {
      failBackupRequest(
        res,
        err,
        'restore',
        serverT({ en: 'Failed to restore backup', fr: 'Échec de la restauration de la sauvegarde' }),
      )
    }
  })

  router.delete('/:id', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return
    const id = readBackupId(req, res)
    if (!id) return

    try {
      const success = await deleteBackup(id, { mode: options.mode })
      if (!success) {
        res.status(404).json({ error: serverT({ en: 'Backup not found', fr: 'Sauvegarde non trouvée' }) })
        return
      }
      res.json({ success: true })
    } catch (err) {
      failBackupRequest(
        res,
        err,
        'delete',
        serverT({ en: 'Failed to delete backup', fr: 'Échec de la suppression de la sauvegarde' }),
      )
    }
  })

  return router
}
