import { useCallback } from 'react'
import { useProjectStore } from '../stores/project'
import { pathBasename } from '../lib/path'
import type { Project } from '@shared/types.js'

export type AddProjectFromFolderResult = { ok: true; project: Project } | { ok: false; permissionDeniedPath?: string }

/**
 * Create a project from a picked folder. Returns the created project, or a
 * permission-denied path (surfaced as PermissionDeniedModal with a retry), or
 * a plain failure. Shared by every "open existing folder as project" entry.
 */
export function useAddProjectFromFolder() {
  const createProject = useProjectStore((state) => state.createProject)
  return useCallback(
    async (path: string): Promise<AddProjectFromFolderResult> => {
      const result = await createProject(pathBasename(path), path)
      if (result && 'id' in result) return { ok: true, project: result }
      if (result && 'error' in result && result.error.code === 'EACCES') {
        return { ok: false, permissionDeniedPath: result.error.path || path }
      }
      return { ok: false }
    },
    [createProject],
  )
}
