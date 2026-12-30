/**
 * Resolved MCP config for scripts and shell commands.
 *
 * Scripts (like `.openfox/tools/jira_get_issue.py`) read MCP servers from JSON
 * files — `.openfox/mcp.json` keeps `${VAR}` placeholders, while the real
 * values the user entered in OpenFox live in the database (APM overrides).
 * Such scripts honour `OPENFOX_MCP_CONFIG`, so we materialize the session's
 * resolved servers there: the script then sees the same values the running
 * MCP servers use.
 */

import { mkdir, writeFile, chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { getSession } from '../db/sessions.js'
import { getMcpManagerForTools } from '../tools/mcp-config.js'

export const MCP_CONFIG_ENV = 'OPENFOX_MCP_CONFIG'

function configCacheDir(): string {
  return join(homedir(), '.cache', 'openfox', 'mcp-configs')
}

/**
 * The env var pointing a child process at the session's resolved MCP servers,
 * or an empty object when there is nothing to expose. Written 0600 — the file
 * carries credentials — and refreshed on every call so it stays current.
 */
export async function buildMcpConfigEnv(sessionId: string, workdir?: string): Promise<Record<string, string>> {
  const mcpManager = getMcpManagerForTools()
  if (!mcpManager) return {}
  let resolvedWorkdir = workdir
  if (!resolvedWorkdir) {
    try {
      resolvedWorkdir = getSession(sessionId)?.workdir
    } catch {
      // DB not initialised (tests, early boot) — nothing to expose yet.
      return {}
    }
  }
  if (!resolvedWorkdir) return {}

  const servers = Object.fromEntries(mcpManager.getAllServers(resolvedWorkdir).map((s) => [s.name, s.config]))
  if (Object.keys(servers).length === 0) return {}

  const dir = configCacheDir()
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, `${sessionId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`)
  await writeFile(file, JSON.stringify({ mcpServers: servers }, null, 2), { encoding: 'utf-8', mode: 0o600 })
  await chmod(file, 0o600).catch(() => undefined)
  return { [MCP_CONFIG_ENV]: file }
}
