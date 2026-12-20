import { useEffect, useState } from 'react'
import { Modal } from '../shared/SelfContainedModal'
import { Button } from '../shared/Button'
import { useT } from '../../hooks/useT'
import { skillDefaultResource, skillResource } from '../../lib/resources'
import type { SkillFull, SkillInfo } from '../../lib/skills-actions'

interface SkillViewModalProps {
  skill: SkillInfo | null
  workdir?: string
  onClose: () => void
}

/** Read-only view of a skill's prompt, mirroring what the Skills settings tab shows. */
export function SkillViewModal({ skill, workdir, onClose }: SkillViewModalProps) {
  const t = useT()
  const [content, setContent] = useState<SkillFull | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!skill) return
    let cancelled = false
    setContent(null)
    setError('')
    const load =
      skill.source === 'bundled' ? skillDefaultResource.refresh(skill.id) : skillResource.refresh(skill.id, workdir)
    void load.then((result) => {
      if (cancelled) return
      if (result) setContent(result)
      else setError(t({ en: 'Could not load this skill.', fr: 'Impossible de charger cette compétence.' }))
    })
    return () => {
      cancelled = true
    }
  }, [skill, workdir, t])

  if (!skill) return null

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t({ en: 'Skill: {{name}}', fr: 'Compétence : {{name}}' }, { name: skill.name })}
      size="xl"
      footer={
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            {t({ en: 'Close', fr: 'Fermer' })}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <span className="font-mono">{skill.id}</span>
          {skill.description && <span>{skill.description}</span>}
        </div>
        {error && <p className="text-xs text-accent-error">{error}</p>}
        {!content && !error && <p className="text-xs text-text-muted">{t({ en: 'Loading…', fr: 'Chargement…' })}</p>}
        {content && (
          <textarea
            readOnly
            value={content.prompt}
            className="h-80 w-full px-3 py-2 bg-bg-tertiary border border-border rounded text-sm font-mono resize-y focus:outline-none"
          />
        )}
      </div>
    </Modal>
  )
}
