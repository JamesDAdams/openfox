import { useEffect, useState } from 'react'
import { Modal } from '../shared/SelfContainedModal'
import { Button } from '../shared/Button'
import { ErrorBanner } from './CRUDModal'
import { SkillMetaFields } from './FormFields'
import { useT } from '../../hooks/useT'
import type { SkillFull } from '../../lib/skills-actions'

export interface SkillEditValues {
  name: string
  description: string
  version: string
  prompt: string
}

interface SkillEditModalProps {
  skill: SkillFull | null
  saving?: boolean
  error?: string | undefined
  onSave: (values: SkillEditValues) => void
  onClose: () => void
}

/** Full skill editor modal matching Settings → Skills (Name, ID, Description, Version, Prompt). */
export function SkillEditModal({ skill, saving = false, error, onSave, onClose }: SkillEditModalProps) {
  const t = useT()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [version, setVersion] = useState('1.0.0')
  const [prompt, setPrompt] = useState('')

  useEffect(() => {
    if (!skill) return
    setName(skill.metadata.name)
    setDescription(skill.metadata.description ?? '')
    setVersion(skill.metadata.version ?? '1.0.0')
    setPrompt(skill.prompt)
  }, [skill])

  if (!skill) return null

  const canSave = !saving && Boolean(name.trim()) && Boolean(prompt.trim())

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t({ en: 'Edit Skill', fr: 'Modifier la compétence' })}
      size="2xl"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t({ en: 'Cancel', fr: 'Annuler' })}
          </Button>
          <Button
            variant="primary"
            disabled={!canSave}
            onClick={() => onSave({ name: name.trim(), description, version: version.trim() || '1.0.0', prompt })}
          >
            {saving ? t({ en: 'Saving...', fr: 'Enregistrement...' }) : t({ en: 'Save', fr: 'Enregistrer' })}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {error ? <ErrorBanner message={error} /> : null}
        <SkillMetaFields
          name={name}
          id={skill.metadata.id}
          description={description}
          version={version}
          onNameChange={setName}
          onDescriptionChange={setDescription}
          onVersionChange={setVersion}
        />
        <div className="border-t border-border pt-3 flex flex-col">
          <label className="block text-xs text-text-secondary mb-1">{t({ en: 'Prompt', fr: 'Invite' })}</label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t({
              en: 'The system prompt for this skill...',
              fr: 'L’invite système pour cette compétence...',
            })}
            className="h-80 w-full px-3 py-2 bg-bg-tertiary border border-border rounded text-sm font-mono resize-y focus:outline-none focus:ring-1 focus:ring-accent-primary"
          />
        </div>
      </div>
    </Modal>
  )
}
