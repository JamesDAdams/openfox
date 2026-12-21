import { useEffect, useState } from 'react'
import type { ApmInstallLink } from '../lib/apm-install-link'
import { useProjects } from '../hooks/useProjects'
import { useT } from '../hooks/useT'
import { installApmRepo } from '../lib/resources'
import { Modal } from './shared/SelfContainedModal'
import { Button } from './shared/Button'
import { Spinner } from './shared/Spinner'

interface InstallApmModalProps {
  link: ApmInstallLink
  onClose: () => void
}

type InstallState =
  | { kind: 'idle' }
  | { kind: 'installing'; target: string }
  | { kind: 'done'; target: string }
  | { kind: 'error'; message: string }

export function InstallApmModal({ link, onClose }: InstallApmModalProps) {
  const t = useT()
  const { projects, loading } = useProjects()
  const [state, setState] = useState<InstallState>({ kind: 'idle' })

  useEffect(() => {
    setState({ kind: 'idle' })
  }, [link])

  const isBusy = state.kind === 'installing'
  const title = link.name ?? link.repoRef

  const installInProject = async (projectName: string, workdir: string) => {
    setState({ kind: 'installing', target: projectName })
    try {
      const result = await installApmRepo('project', link.repoRef, workdir)
      if (!result.ok) {
        setState({ kind: 'error', message: result.error ?? t({ en: 'Install failed', fr: 'Échec de l’installation' }) })
        return
      }
      setState({ kind: 'done', target: projectName })
    } catch (err) {
      setState({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }

  const installGlobal = async () => {
    setState({ kind: 'installing', target: t({ en: 'Global', fr: 'Global' }) })
    try {
      const result = await installApmRepo('global', link.repoRef)
      if (!result.ok) {
        setState({ kind: 'error', message: result.error ?? t({ en: 'Install failed', fr: 'Échec de l’installation' }) })
        return
      }
      setState({ kind: 'done', target: t({ en: 'Global', fr: 'Global' }) })
    } catch (err) {
      setState({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t({ en: 'Install APM package', fr: 'Installer le paquet APM' })}
      size="md"
      footer={
        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isBusy}>
            {state.kind === 'done' ? t({ en: 'Close', fr: 'Fermer' }) : t({ en: 'Cancel', fr: 'Annuler' })}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <div className="text-sm font-medium text-text-primary break-all">{title}</div>
          {link.name ? <div className="text-xs text-text-muted break-all mt-0.5">{link.repoRef}</div> : null}
        </div>

        {state.kind === 'done' ? (
          <p className="text-sm text-accent-primary">
            {t({ en: 'Installed in {{target}}.', fr: 'Installé dans {{target}}.' }, { target: state.target })}
          </p>
        ) : (
          <>
            <p className="text-sm text-text-secondary">
              {t({ en: 'Choose where to install this package:', fr: 'Choisissez où installer ce paquet :' })}
            </p>

            {loading && projects.length === 0 ? (
              <div className="flex items-center justify-center py-4">
                <Spinner />
              </div>
            ) : (
              <div className="flex flex-col gap-1 max-h-72 overflow-y-auto">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void installGlobal()}
                  className="text-left rounded border border-border hover:bg-bg-tertiary disabled:opacity-50 px-3 py-2"
                >
                  <div className="text-sm font-medium text-text-primary">
                    {t({ en: 'Global (all projects)', fr: 'Global (tous les projets)' })}
                  </div>
                  <div className="text-xs text-text-muted">
                    {isBusy && state.target === t({ en: 'Global', fr: 'Global' })
                      ? t({ en: 'Installing…', fr: 'Installation…' })
                      : t({ en: 'Available in every project', fr: 'Disponible dans tous les projets' })}
                  </div>
                </button>

                {projects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => void installInProject(project.name, project.workdir)}
                    className="text-left rounded border border-border hover:bg-bg-tertiary disabled:opacity-50 px-3 py-2"
                  >
                    <div className="text-sm font-medium text-text-primary break-all">{project.name}</div>
                    <div className="text-xs text-text-muted break-all">
                      {isBusy && state.target === project.name
                        ? t({ en: 'Installing…', fr: 'Installation…' })
                        : project.workdir}
                    </div>
                  </button>
                ))}

                {!loading && projects.length === 0 ? (
                  <p className="text-xs text-text-muted">
                    {t({ en: 'No projects found in OpenFox.', fr: 'Aucun projet trouvé dans OpenFox.' })}
                  </p>
                ) : null}
              </div>
            )}
          </>
        )}

        {state.kind === 'error' ? <p className="text-xs text-accent-error break-words">{state.message}</p> : null}
      </div>
    </Modal>
  )
}
