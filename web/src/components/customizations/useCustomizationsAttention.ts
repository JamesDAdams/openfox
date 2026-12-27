import { useResourceWhen } from '../../hooks/useResource'
import { skillsResource } from '../../lib/resources'

/** Skills still stored in the legacy `.skill.md` layout (amber dot + "needs migration"). */
export function useLegacySkillCount(workdir?: string, enabled = true) {
  const { data: skillsData } = useResourceWhen(enabled, skillsResource, workdir)
  if (!enabled) return 0
  const all = [...(skillsData?.defaults ?? []), ...(skillsData?.userItems ?? []), ...(skillsData?.projectItems ?? [])]
  return new Set(all.filter((skill) => skill.legacy).map((skill) => skill.id)).size
}
