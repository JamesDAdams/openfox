import { Button } from './Button'
import { useT } from '../../hooks/useT'

/**
 * Right-aligned Save row shared by the settings forms: shows "Saved" for a
 * short confirmation window after a successful write.
 */
export function SettingsSaveRow({ saved, onSave }: { saved: boolean; onSave: () => void }) {
  const t = useT()
  return (
    <div className="flex justify-end">
      <Button variant="primary" size="sm" onClick={onSave}>
        {saved ? t({ en: 'Saved', fr: 'Enregistré' }) : t({ en: 'Save', fr: 'Enregistrer' })}
      </Button>
    </div>
  )
}
