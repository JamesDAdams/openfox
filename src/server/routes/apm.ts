import { Router } from 'express'
import type { Request, Response } from 'express'
import type { ApmItemKind, ApmScope, ApmStatus } from '../../shared/apm.js'
import type { ApmOutdatedCache } from '../apm/state.js'
import { serverT } from '../i18n.js'
import {
  checkApmOutdated,
  getApmStatus,
  installApmPackage,
  uninstallApmPackage,
  updateApmPackages,
} from '../apm/cli.js'
import { setApmAutoUpdate, setApmItemDisabled, setApmMcpOverride, setApmResolution } from '../apm/state.js'

export interface ApmRoutesOptions {
  onScopeMutated?: (scope: ApmScope, workdir?: string) => Promise<void>
  onStatusChanged?: (scope: ApmScope, workdir?: string) => Promise<void>
}

type ScopeResolution = { ok: true; scope: ApmScope; workdir?: string | undefined } | { ok: false; error: string }

function resolveScopeParams(rawScope: unknown, rawWorkdir: unknown): ScopeResolution {
  const scope = rawScope === 'project' ? 'project' : rawScope === undefined || rawScope === 'global' ? 'global' : null
  if (!scope) {
    return {
      ok: false,
      error: serverT({
        en: 'Invalid scope (must be "global" or "project")',
        fr: 'Portée invalide ("global" ou "project" requis)',
      }),
    }
  }
  if (scope === 'project') {
    if (typeof rawWorkdir !== 'string' || !rawWorkdir.trim()) {
      return {
        ok: false,
        error: serverT({ en: 'workdir is required for project scope', fr: 'workdir requis pour la portée projet' }),
      }
    }
    return { ok: true, scope, workdir: rawWorkdir.trim() }
  }
  return { ok: true, scope }
}

function resolveBodyScope(res: Response, body: { scope?: unknown; workdir?: unknown } | undefined): ScopeResolution {
  const resolved = resolveScopeParams(body?.scope, body?.workdir)
  if (!resolved.ok) res.status(400).json({ error: resolved.error })
  return resolved
}

function requireStringField(res: Response, value: unknown, en: string, fr: string): string | null {
  if (typeof value === 'string' && value.trim()) return value
  res.status(400).json({ error: serverT({ en, fr }) })
  return null
}

interface MutationPayload {
  ok: boolean
  output?: string
  error?: string
}

async function runMutation(
  req: Request,
  res: Response,
  options: ApmRoutesOptions,
  run: (scope: ApmScope, workdir?: string) => Promise<MutationPayload>,
  failureStatus: number,
): Promise<void> {
  const body = req.body as { scope?: unknown; workdir?: unknown } | undefined
  const resolved = resolveBodyScope(res, body)
  if (!resolved.ok) return
  try {
    const result = await run(resolved.scope, resolved.workdir)
    if (!result.ok) {
      const status = await getApmStatus(resolved.scope, resolved.workdir)
      res.status(failureStatus).json({ ok: false, error: result.error, output: result.output, status })
      return
    }
    await options.onScopeMutated?.(resolved.scope, resolved.workdir)
    const status = await getApmStatus(resolved.scope, resolved.workdir)
    res.json({ ok: true, output: result.output, status })
  } catch (err) {
    res.status(failureStatus).json({ ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}

/** Broadcast + respond with the fresh status after a small scope mutation. */
async function respondWithStatus(
  res: Response,
  options: ApmRoutesOptions,
  scope: ApmScope,
  workdir: string | undefined,
  hook: 'onScopeMutated' | 'onStatusChanged',
): Promise<void> {
  await options[hook]?.(scope, workdir)
  const status = await getApmStatus(scope, workdir)
  res.json({ ok: true, status })
}

interface ItemTarget {
  body: Record<string, unknown>
  scope: ApmScope
  workdir?: string | undefined
  kind: ApmItemKind
  id: string
}

/** Validate scope + `kind` + `id` shared by the per-item PUT routes. */
function resolveItemTarget(res: Response, rawBody: unknown): ItemTarget | null {
  const body = (rawBody ?? {}) as Record<string, unknown>
  const resolved = resolveBodyScope(res, body)
  if (!resolved.ok) return null
  const kind = body['kind']
  if (
    kind !== 'skill' &&
    kind !== 'agent' &&
    kind !== 'workflow' &&
    kind !== 'command' &&
    kind !== 'script' &&
    kind !== 'mcp'
  ) {
    res.status(400).json({
      error: serverT({
        en: 'kind must be one of: skill, agent, workflow, command, script, mcp',
        fr: 'kind doit valoir : skill, agent, workflow, command, script ou mcp',
      }),
    })
    return null
  }
  const id = body['id']
  if (typeof id !== 'string' || !id.trim()) {
    res.status(400).json({ error: serverT({ en: 'id is required', fr: 'id est requis' }) })
    return null
  }
  return { body, scope: resolved.scope, workdir: resolved.workdir, kind, id }
}

async function applyItemMutation(
  res: Response,
  options: ApmRoutesOptions,
  target: ItemTarget,
  apply: () => void,
): Promise<void> {
  try {
    apply()
    await respondWithStatus(res, options, target.scope, target.workdir, 'onScopeMutated')
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}

export function createApmRoutes(options: ApmRoutesOptions = {}): Router {
  const router = Router()

  router.get('/status', async (req: Request, res: Response) => {
    const resolved = resolveScopeParams(req.query['scope'], req.query['workdir'])
    if (!resolved.ok) return res.status(400).json({ error: resolved.error })
    try {
      if (resolved.scope === 'project') {
        const { relocateApmProjectFiles } = await import('../apm/relocate.js')
        await relocateApmProjectFiles(resolved.workdir).catch(() => undefined)
      }
      const status = await getApmStatus(resolved.scope, resolved.workdir)
      res.json({ status })
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
    }
  })

  router.post('/install', (req: Request, res: Response) =>
    runMutation(
      req,
      res,
      options,
      async (scope, workdir) => {
        const repoRef = requireStringField(
          res,
          (req.body as { repoRef?: unknown })?.repoRef,
          'repoRef is required',
          'Le lien du dépôt (repoRef) est requis',
        )
        if (repoRef === null) return { ok: false }
        return installApmPackage(scope, repoRef, workdir)
      },
      400,
    ),
  )

  router.post('/uninstall', (req: Request, res: Response) =>
    runMutation(
      req,
      res,
      options,
      async (scope, workdir) => {
        const pkgRef = requireStringField(
          res,
          (req.body as { pkgRef?: unknown })?.pkgRef,
          'pkgRef is required',
          'La référence du paquet (pkgRef) est requise',
        )
        if (pkgRef === null) return { ok: false }
        return uninstallApmPackage(scope, pkgRef, workdir)
      },
      400,
    ),
  )

  router.post('/update', (req: Request, res: Response) =>
    runMutation(
      req,
      res,
      options,
      async (scope, workdir) => {
        const rawPkgRef = (req.body as { pkgRef?: unknown })?.pkgRef
        const pkgRef = typeof rawPkgRef === 'string' && rawPkgRef.trim() ? rawPkgRef.trim() : undefined
        return updateApmPackages(scope, pkgRef, workdir)
      },
      400,
    ),
  )

  router.post('/check-updates', async (req: Request, res: Response) => {
    const body = req.body as { scope?: unknown; workdir?: unknown } | undefined
    const resolved = resolveBodyScope(res, body)
    if (!resolved.ok) return
    try {
      const outdated: ApmOutdatedCache = await checkApmOutdated(resolved.scope, resolved.workdir)
      await options.onStatusChanged?.(resolved.scope, resolved.workdir)
      const status: ApmStatus = await getApmStatus(resolved.scope, resolved.workdir)
      res.json({ ok: !outdated.error, outdated, status, ...(outdated.error ? { error: outdated.error } : {}) })
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) })
    }
  })

  router.put('/auto-update', async (req: Request, res: Response) => {
    const body = req.body as { scope?: unknown; workdir?: unknown; enabled?: unknown } | undefined
    const resolved = resolveBodyScope(res, body)
    if (!resolved.ok) return
    if (typeof body?.enabled !== 'boolean') {
      return res
        .status(400)
        .json({ error: serverT({ en: 'enabled must be a boolean', fr: 'enabled doit être un booléen' }) })
    }
    try {
      setApmAutoUpdate(resolved.scope, body.enabled, resolved.workdir)
      await respondWithStatus(res, options, resolved.scope, resolved.workdir, 'onStatusChanged')
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) })
    }
  })

  router.put('/item-disabled', async (req: Request, res: Response) => {
    const target = resolveItemTarget(res, req.body)
    if (!target) return
    if (typeof target.body['disabled'] !== 'boolean') {
      return res.status(400).json({
        error: serverT({ en: 'disabled must be a boolean', fr: 'disabled doit être un booléen' }),
      })
    }
    await applyItemMutation(res, options, target, () =>
      setApmItemDisabled(target.scope, target.kind, target.id, target.body['disabled'] === true, target.workdir),
    )
  })

  router.put('/mcp-config', async (req: Request, res: Response) => {
    const target = resolveItemTarget(res, req.body)
    if (!target || target.kind !== 'mcp') {
      if (target) res.status(400).json({ error: serverT({ en: 'kind must be "mcp"', fr: 'kind doit valoir « mcp »' }) })
      return
    }
    const config = target.body['config']
    if (config !== null && (typeof config !== 'object' || Array.isArray(config))) {
      return res.status(400).json({
        error: serverT({
          en: 'config must be an object or null',
          fr: 'config doit être un objet ou null',
        }),
      })
    }
    await applyItemMutation(res, options, target, () =>
      setApmMcpOverride(
        target.scope,
        target.id,
        config as import('../mcp/types.js').McpServerConfig | null,
        target.workdir,
      ),
    )
  })

  router.put('/resolution', async (req: Request, res: Response) => {
    const target = resolveItemTarget(res, req.body)
    if (!target) return
    const resolution = target.body['resolution']
    if (resolution !== 'apm' && resolution !== 'existing') {
      return res.status(400).json({
        error: serverT({
          en: 'resolution must be "apm" or "existing"',
          fr: 'resolution doit valoir « apm » ou « existing »',
        }),
      })
    }
    await applyItemMutation(res, options, target, () =>
      setApmResolution(target.scope, target.kind, target.id, resolution, target.workdir),
    )
  })

  return router
}
