import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { classifyDeployedFiles, parseApmLockfile } from './cli.js'

export interface ApmDeployedIds {
  skills: Set<string>
  agents: Set<string>
  workflows: Set<string>
  commands: Set<string>
  scripts: Set<string>
}

export interface ApmDeployedScope {
  ids: ApmDeployedIds
  paths: Set<string>
}

function emptyIds(): ApmDeployedIds {
  return {
    skills: new Set(),
    agents: new Set(),
    workflows: new Set(),
    commands: new Set(),
    scripts: new Set(),
  }
}

export function normalizePathVariants(target: string): string[] {
  const resolved = resolve(target)
  try {
    const real = realpathSync(resolved)
    return real === resolved ? [resolved] : [resolved, real]
  } catch {
    return [resolved]
  }
}

async function collectScope(lockfilePath: string, bases: string[], out: ApmDeployedScope): Promise<void> {
  const lockfile = await parseApmLockfile(lockfilePath)
  if (!lockfile) return
  for (const dep of lockfile.dependencies) {
    const classified = classifyDeployedFiles(dep.deployedFiles)
    for (const id of classified.skills) out.ids.skills.add(id)
    for (const id of classified.agents) out.ids.agents.add(id)
    for (const id of classified.workflows) out.ids.workflows.add(id)
    for (const id of classified.commands) out.ids.commands.add(id)
    for (const id of classified.scripts) out.ids.scripts.add(id)
    for (const file of dep.deployedFiles) {
      if (isAbsolute(file)) {
        for (const path of normalizePathVariants(file)) out.paths.add(path)
        continue
      }
      for (const base of bases) {
        for (const path of normalizePathVariants(join(base, file))) out.paths.add(path)
      }
    }
  }
}

/**
 * sha256 digests APM recorded for the files it deployed in a project lockfile.
 * After relocation the APM copies live under `.openfox/`, so a project item is
 * APM's own copy when its bytes still match one of these digests.
 */
export async function readApmDeployedHashes(options: { workdir?: string | undefined } = {}): Promise<Set<string>> {
  const out = new Set<string>()
  const workdir = options.workdir?.trim()
  if (!workdir) return out
  const lockfile = await parseApmLockfile(join(workdir, 'apm.lock.yaml'))
  for (const dep of lockfile?.dependencies ?? []) {
    for (const hash of Object.values(dep.deployedFileHashes)) out.add(hash)
  }
  return out
}

/**
 * What APM deployed for a scope: IDs (used for the badge, so a skill/agent copy
 * is still recognised as APM-provided) and absolute paths (used to tell an
 * APM-deployed file from a pre-existing user one when resolving conflicts).
 * Global lockfiles are skipped under test (the developer's real ~/.apm would
 * leak into unit tests) unless `homeDir` is given.
 */
export async function readApmDeployedScope(
  options: {
    workdir?: string | undefined
    homeDir?: string | undefined
  } = {},
): Promise<ApmDeployedScope> {
  const out: ApmDeployedScope = { ids: emptyIds(), paths: new Set() }
  const isTest = Boolean(process.env['VITEST'] || process.env['OPENFOX_TEST_DIR'])
  const home = options.homeDir ?? homedir()
  if (options.homeDir !== undefined || !isTest) {
    const apmHome = process.env['APM_HOME']?.trim() || join(home, '.apm')
    await collectScope(join(apmHome, 'apm.lock.yaml'), [home, apmHome], out)
  }
  const workdir = options.workdir?.trim()
  if (workdir) await collectScope(join(workdir, 'apm.lock.yaml'), [workdir], out)
  return out
}

export async function readApmDeployedIds(
  options: {
    workdir?: string | undefined
    homeDir?: string | undefined
  } = {},
): Promise<ApmDeployedIds> {
  return (await readApmDeployedScope(options)).ids
}

/** True when `target` (a file OpenFox loaded) was written by APM. */
export function isApmDeployedPath(deployed: ApmDeployedScope, target: string | undefined): boolean {
  if (!deployed.paths.size || !target) return false
  return normalizePathVariants(target).some((path) => deployed.paths.has(path))
}
