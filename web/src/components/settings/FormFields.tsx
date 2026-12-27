import { FormField } from './CRUDModal'
import { useT } from '../../hooks/useT'

interface NameIdFieldsProps {
  name: string
  id: string
  nameLabel?: string
  idLabel?: string
  namePlaceholder?: string
  idPlaceholder?: string
  nameHint?: string
  readOnlyId?: boolean
  readOnlyHint?: string
  onNameChange: (name: string) => void
  onIdChange: (id: string) => void
}

export function NameIdFields({
  name,
  id,
  nameLabel = 'Name',
  idLabel = 'ID',
  namePlaceholder = 'My Item',
  idPlaceholder = 'my-item',
  nameHint,
  readOnlyId = false,
  readOnlyHint = '(read-only)',
  onNameChange,
  onIdChange,
}: NameIdFieldsProps) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <FormField label={nameLabel} value={name} onChange={onNameChange} placeholder={namePlaceholder} hint={nameHint} />
      <FormField
        label={idLabel}
        value={id}
        onChange={onIdChange}
        readOnly={readOnlyId}
        placeholder={idPlaceholder}
        hint={readOnlyId ? readOnlyHint : undefined}
        mono
      />
    </div>
  )
}

interface SkillMetaFieldsProps {
  name: string
  id: string
  description: string
  version: string
  readOnly?: boolean
  onNameChange: (name: string) => void
  onDescriptionChange: (description: string) => void
  onVersionChange: (version: string) => void
}

/** Skill identity + description/version block shared by the New/Edit skill forms. */
export function SkillMetaFields({
  name,
  id,
  description,
  version,
  readOnly = false,
  onNameChange,
  onDescriptionChange,
  onVersionChange,
}: SkillMetaFieldsProps) {
  const t = useT()
  return (
    <>
      <NameIdFields
        name={name}
        id={id}
        nameLabel={t({ en: 'Name', fr: 'Nom' })}
        idLabel={t({ en: 'ID', fr: 'ID' })}
        namePlaceholder={t({ en: 'My Skill', fr: 'Ma compétence' })}
        idPlaceholder="my-skill"
        readOnlyId={true}
        onNameChange={onNameChange}
        onIdChange={() => {}}
      />
      <div className="grid grid-cols-2 gap-3">
        <FormField
          label={t({ en: 'Description', fr: 'Description' })}
          value={description}
          onChange={onDescriptionChange}
          placeholder={t({ en: 'What this skill does...', fr: 'Ce que fait cette compétence...' })}
          readOnly={readOnly}
        />
        <FormField
          label={t({ en: 'Version', fr: 'Version' })}
          value={version}
          onChange={onVersionChange}
          placeholder="1.0.0"
          readOnly={readOnly}
        />
      </div>
    </>
  )
}
