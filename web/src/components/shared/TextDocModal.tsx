import { useState } from 'react'
import { Modal } from './SelfContainedModal'
import { Button } from './Button'
import { useT } from '../../hooks/useT'

interface TextDocModalProps {
  title: string
  subtitle?: string
  value: string
  editable?: boolean
  saving?: boolean
  error?: string
  onSave?: (value: string) => void
  onClose: () => void
}

/** Read-only or editable full-text view of a customization (skill prompt, instruction file). */
export function TextDocModal({
  title,
  subtitle,
  value,
  editable = false,
  saving = false,
  error,
  onSave,
  onClose,
}: TextDocModalProps) {
  const t = useT()
  const [draft, setDraft] = useState(value)
  const dirty = draft !== value

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={title}
      size="xl"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t({ en: 'Close', fr: 'Fermer' })}
          </Button>
          {editable ? (
            <Button variant="primary" disabled={!dirty || saving} onClick={() => onSave?.(draft)}>
              {saving ? t({ en: 'Saving...', fr: 'Enregistrement...' }) : t({ en: 'Save', fr: 'Enregistrer' })}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="space-y-3">
        {subtitle ? <div className="text-xs text-text-muted font-mono break-all">{subtitle}</div> : null}
        {error ? <p className="text-xs text-accent-error">{error}</p> : null}
        <textarea
          readOnly={!editable}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="h-80 w-full px-3 py-2 bg-bg-tertiary border border-border rounded text-sm font-mono resize-y focus:outline-none focus:ring-1 focus:ring-accent-primary"
        />
      </div>
    </Modal>
  )
}
