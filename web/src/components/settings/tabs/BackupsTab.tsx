import { SETTINGS_KEYS } from '../../../lib/resources'
import { useSetting } from '../../../hooks/useSetting'
import { BackupsSection } from '../BackupsSection'

export function BackupsTab() {
  const updateChannel = useSetting(SETTINGS_KEYS.UPDATE_CHANNEL, 'stable').value || 'stable'
  return <BackupsSection channel={updateChannel} />
}
