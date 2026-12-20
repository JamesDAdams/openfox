import { useState } from 'react'
import { useT } from '../../hooks/useT'

/** Small MCP server icon loaded from a user/APM-provided URL; hidden if it fails to load. */
export function McpServerIcon({ icon, size = 16 }: { icon?: string | undefined; size?: number }) {
  const t = useT()
  const [failed, setFailed] = useState(false)
  if (!icon || failed) return null
  return (
    <img
      src={icon}
      alt={t({ en: 'MCP server icon', fr: 'Icône du serveur MCP' })}
      width={size}
      height={size}
      onError={() => setFailed(true)}
      className="shrink-0 rounded object-contain"
      style={{ width: size, height: size }}
    />
  )
}
