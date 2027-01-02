import { useT } from '../../hooks/useT'
import { useResource } from '../../hooks/useResource'
import { agentsResource } from '../../lib/resources'
import { dedupById } from '../../lib/modal-utils'

interface AgentLike {
  id: string
  name: string
  subagent?: boolean
}

interface ProjectDefaultAgentFieldProps {
  workdir: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  id?: string
}

/**
 * Shared "Default Agent" selector for a project, used in both
 * Project Settings and Customizations → Agents.
 */
export function ProjectDefaultAgentField({
  workdir,
  value,
  onChange,
  disabled = false,
  id = 'project-default-agent',
}: ProjectDefaultAgentFieldProps) {
  const t = useT()
  const { data } = useResource(agentsResource, workdir)
  const defaultAgents = (data?.defaults ?? []) as AgentLike[]
  const userAgents = (data?.userItems ?? []) as AgentLike[]
  const projectAgents = (data?.projectItems ?? []) as AgentLike[]

  const topLevelByScope = {
    builtin: defaultAgents.filter((a) => !a.subagent),
    user: userAgents.filter((a) => !a.subagent),
    project: projectAgents.filter((a) => !a.subagent),
  }
  const topLevelAgents = dedupById(dedupById(topLevelByScope.builtin, topLevelByScope.user), topLevelByScope.project)
  const scopeOrder = [
    { label: t({ en: 'Project', fr: 'Projet' }), agents: topLevelByScope.project },
    { label: t({ en: 'User', fr: 'Utilisateur' }), agents: topLevelByScope.user },
    { label: t({ en: 'Built-in', fr: 'Intégrés' }), agents: topLevelByScope.builtin },
  ]
  const groupedAgents = scopeOrder.map((scope) => ({
    label: scope.label,
    agents: scope.agents.filter(
      (agent) =>
        !scopeOrder
          .slice(0, scopeOrder.indexOf(scope))
          .some((higher) => higher.agents.some((candidate) => candidate.id === agent.id)),
    ),
  }))

  const currentAgentMissing = value !== '' && !topLevelAgents.some((a) => a.id === value)

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-text-primary mb-1 flex-shrink-0">
        {t({ en: 'Default Agent', fr: 'Agent par défaut' })}
      </label>
      <p className="text-sm text-text-muted mb-3">
        {t({
          en: 'Default agent for new sessions in this project. Choose "Use system default" to follow the global default agent. Existing sessions are not affected.',
          fr: 'Agent par défaut pour les nouvelles sessions de ce projet. Choisissez « Utiliser le défaut système » pour suivre l’agent global par défaut. Les sessions existantes ne sont pas affectées.',
        })}
      </p>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 text-sm bg-bg-primary border border-border rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary"
        disabled={disabled}
      >
        <option value="">{t({ en: 'Use system default', fr: 'Utiliser le défaut système' })}</option>
        {currentAgentMissing && (
          <option value={value}>
            {value} {t({ en: '(missing agent)', fr: '(agent manquant)' })}
          </option>
        )}
        {groupedAgents.map(
          ({ label, agents }) =>
            agents.length > 0 && (
              <optgroup key={label} label={label}>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </optgroup>
            ),
        )}
      </select>
      {currentAgentMissing && (
        <p className="text-xs text-red-400 mt-1">
          {t(
            {
              en: 'The stored default agent "{{agent}}" no longer exists. Pick another agent to restore a valid default.',
              fr: 'L’agent par défaut enregistré « {{agent}} » n’existe plus. Choisissez un autre agent pour restaurer un défaut valide.',
            },
            { agent: value },
          )}
        </p>
      )}
      {topLevelAgents.length === 0 && (
        <p className="text-xs text-text-muted mt-1">
          {t({
            en: 'No agents available. Create one in the Agents modal.',
            fr: 'Aucun agent disponible. Créez-en un dans la fenêtre Agents.',
          })}
        </p>
      )}
    </div>
  )
}
