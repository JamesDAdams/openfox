import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { which } from '../utils/which.js'
import type { Diagnostic } from '../../shared/types.js'
import type { LanguageConfig, LspManagerInterface } from './types.js'
import { LspServer, type CodeLocation, type SymbolInfo, type HoverInfo } from './server.js'
import { detectLanguage } from './languages.js'
import { logger } from '../utils/logger.js'

// ============================================================================
// LSP Manager
// ============================================================================

/**
 * Manages multiple LSP servers for a session.
 * Lazy-starts servers on first file access for each language.
 */
export class LspManager implements LspManagerInterface {
  private workdir: string
  private sessionId: string
  private servers = new Map<string, LspServer>() // language id -> server
  private unavailableServers = new Set<string>() // language ids we've tried and failed
  private serverPromises = new Map<string, Promise<LspServer | null>>() // pending server starts
  private dismissedHints = new Set<string>() // hints already shown this session

  constructor(workdir: string, sessionId: string) {
    this.workdir = workdir
    this.sessionId = sessionId
  }

  // ============================================================================
  // Server Management
  // ============================================================================

  private async getOrCreateServer(config: LanguageConfig): Promise<LspServer | null> {
    const langId = config.id

    // Already have a running server?
    const existing = this.servers.get(langId)
    if (existing?.isRunning()) {
      return existing
    }

    // Already known to be unavailable?
    if (this.unavailableServers.has(langId)) {
      return null
    }

    // Already starting?
    const pending = this.serverPromises.get(langId)
    if (pending) {
      return pending
    }

    // Start a new server
    const promise = this.startServer(config)
    this.serverPromises.set(langId, promise)

    try {
      const server = await promise
      return server
    } finally {
      this.serverPromises.delete(langId)
    }
  }

  private async startServer(config: LanguageConfig): Promise<LspServer | null> {
    const langId = config.id

    // Check if command exists (checks bundled, project-local, then system PATH)
    const commandPath = await which(config.serverCommand, this.workdir)
    if (!commandPath) {
      logger.warn('LSP server not installed, skipping', {
        language: langId,
        command: config.serverCommand,
        sessionId: this.sessionId,
      })
      this.unavailableServers.add(langId)
      return null
    }

    // Create and start server with resolved command path
    const server = new LspServer(config, this.workdir, commandPath)

    try {
      await server.start()
      this.servers.set(langId, server)

      logger.debug('LSP server started for session', {
        language: langId,
        sessionId: this.sessionId,
      })

      return server
    } catch (error) {
      logger.warn('Failed to start LSP server', {
        language: langId,
        error: error instanceof Error ? error.message : String(error),
        sessionId: this.sessionId,
      })
      this.unavailableServers.add(langId)
      return null
    }
  }

  private async getServerForFile(path: string): Promise<LspServer | null> {
    const config = detectLanguage(path)
    if (!config) {
      return null
    }

    return this.getOrCreateServer(config)
  }

  // ============================================================================
  // Public Interface
  // ============================================================================

  /**
   * Notify LSP that a file has changed and get diagnostics.
   * This is the main entry point for tools like write_file and edit_file.
   */
  async notifyFileChange(path: string, content: string, awaitDiagnostics: boolean = true): Promise<Diagnostic[]> {
    const server = await this.getServerForFile(path)
    if (!server) {
      return []
    }

    try {
      // Send the change to LSP
      await server.didChange(path, content)

      // Skip the diagnostics round-trip when the caller does not need it
      // (e.g. intermediate edits of a same-file batch — the last edit waits
      // and reports the final state). The doc is kept in sync either way.
      if (!awaitDiagnostics) {
        return []
      }

      // Wait for and return diagnostics
      const diagnostics = await server.getDiagnosticsWithWait(path)

      return diagnostics
    } catch (error) {
      logger.error('Error notifying LSP of file change', {
        path,
        error: error instanceof Error ? error.message : String(error),
        sessionId: this.sessionId,
      })
      return []
    }
  }

  /**
   * Get current diagnostics for a file without triggering a change.
   */
  getDiagnostics(path: string): Diagnostic[] {
    const config = detectLanguage(path)
    if (!config) {
      return []
    }

    const server = this.servers.get(config.id)
    if (!server?.isRunning()) {
      return []
    }

    return server.getDiagnostics(path)
  }

  /**
   * Check if LSP is available for a given file type.
   * Returns true if we have or can start a server for this file type.
   */
  isAvailableFor(path: string): boolean {
    const config = detectLanguage(path)
    if (!config) {
      return false
    }

    // Check if we know it's unavailable
    if (this.unavailableServers.has(config.id)) {
      return false
    }

    // We have a server or can potentially start one
    return true
  }

  /**
   * Get installation hint for a file's language server, if it's not installed.
   * Returns the hint once per session; subsequent calls return null
   * to avoid spamming the user on every edit.
   */
  getInstallHint(path: string): string | null {
    const config = detectLanguage(path)
    if (!config?.installHint) {
      return null
    }

    if (this.unavailableServers.has(config.id) && !this.dismissedHints.has(config.id)) {
      this.dismissedHints.add(config.id)
      return config.installHint
    }

    return null
  }

  // ============================================================================
  // Code Navigation Queries
  // ============================================================================

  /**
   * Find the definition of a symbol at the given position.
   */
  async getDefinition(path: string, line: number, character: number): Promise<CodeLocation[]> {
    const server = await this.getServerForFile(path)
    if (!server) return []
    return server.getDefinition(path, line, character)
  }

  /**
   * Find all references to a symbol at the given position.
   */
  async getReferences(path: string, line: number, character: number): Promise<CodeLocation[]> {
    const server = await this.getServerForFile(path)
    if (!server) return []
    return server.getReferences(path, line, character)
  }

  /**
   * Find the type definition of a symbol at the given position.
   */
  async getTypeDefinition(path: string, line: number, character: number): Promise<CodeLocation[]> {
    const server = await this.getServerForFile(path)
    if (!server) return []
    return server.getTypeDefinition(path, line, character)
  }

  /**
   * Search workspace for a symbol by name.
   * Uses the first available server that supports workspace/symbol.
   */
  async findWorkspaceSymbol(query: string): Promise<SymbolInfo[]> {
    for (const server of this.servers.values()) {
      if (server.isRunning()) {
        const results = await server.findWorkspaceSymbol(query)
        if (results.length > 0) return results
      }
    }
    return []
  }

  /**
   * Open a file to seed the LSP server, then search for a workspace symbol.
   *
   * Some LSP servers (e.g., typescript-language-server) only index projects
   * after a file is opened via textDocument/didOpen. This method:
   * 1. Detects the language from the file and starts the appropriate server
   * 2. Reads the file from disk and sends didOpen to trigger project indexing
   * 3. Sends a hover request to flush the notification queue (JSON-RPC processes
   *    requests sequentially, so the server must finish didOpen before responding)
   * 4. Queries workspace/symbol for the given symbol
   */
  async seedAndFindWorkspaceSymbol(query: string, filePath: string): Promise<SymbolInfo[]> {
    const server = await this.getServerForFile(filePath)
    if (!server?.isRunning()) return []

    try {
      const content = readFileSync(filePath, 'utf-8')
      await server.didOpen(filePath, content)
      // Flush: send a harmless request to force sequential processing.
      // The server must finish didOpen before it can respond to hover.
      await server.getHoverInfo(filePath, 0, 0)
    } catch (error) {
      logger.warn('Failed to seed LSP server', {
        path: filePath,
        error: error instanceof Error ? error.message : String(error),
        sessionId: this.sessionId,
      })
      return []
    }

    return server.findWorkspaceSymbol(query)
  }

  /**
   * Get hover information for a symbol at the given position.
   */
  async getHoverInfo(path: string, line: number, character: number): Promise<HoverInfo | null> {
    const server = await this.getServerForFile(path)
    if (!server) return null
    return server.getHoverInfo(path, line, character)
  }

  // ============================================================================
  // Shutdown
  // ============================================================================

  /**
   * Shutdown all LSP servers.
   */
  async shutdown(): Promise<void> {
    const shutdownPromises: Promise<void>[] = []

    for (const server of this.servers.values()) {
      shutdownPromises.push(server.stop())
    }

    await Promise.all(shutdownPromises)

    this.servers.clear()
    this.unavailableServers.clear()
    this.serverPromises.clear()

    logger.debug('LSP manager shutdown complete', { sessionId: this.sessionId })
  }

  /**
   * Get status of all servers.
   */
  getStatus(): { language: string; state: string }[] {
    return Array.from(this.servers.entries()).map(([lang, server]) => ({
      language: lang,
      state: server.getState(),
    }))
  }
}

// ============================================================================
// Workdir-Pooled LSP Manager Registry (with idle eviction)
// ============================================================================

interface PooledLspEntry {
  workdir: string
  manager: LspManager
  sessions: Set<string>
  lastUsedAt: number
}

const DEFAULT_LSP_IDLE_TIMEOUT_MS = 10 * 60_000
const LSP_SWEEP_INTERVAL_MS = 60_000

const workdirManagers = new Map<string, PooledLspEntry>()
const sessionToWorkdir = new Map<string, string>()
let idleSweepTimer: ReturnType<typeof setInterval> | null = null

function getLspIdleTimeoutMs(): number {
  const raw = process.env['OPENFOX_LSP_IDLE_TIMEOUT_MS']
  if (raw) {
    const parsed = parseInt(raw, 10)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return DEFAULT_LSP_IDLE_TIMEOUT_MS
}

function normalizeWorkdir(workdir: string): string {
  return resolve(workdir)
}

function startIdleSweeper(): void {
  if (idleSweepTimer !== null) return
  idleSweepTimer = setInterval(() => {
    void evictIdleLspManagers()
  }, LSP_SWEEP_INTERVAL_MS)
  idleSweepTimer.unref?.()
}

function stopIdleSweeper(): void {
  if (idleSweepTimer !== null) {
    clearInterval(idleSweepTimer)
    idleSweepTimer = null
  }
}

/**
 * Shut down pooled LSP managers that have not been touched within the idle TTL.
 */
export async function evictIdleLspManagers(maxIdleMs: number = getLspIdleTimeoutMs()): Promise<number> {
  const cutoff = Date.now() - maxIdleMs
  const toEvict: Array<[string, PooledLspEntry]> = []
  for (const [key, entry] of workdirManagers) {
    if (entry.lastUsedAt <= cutoff) {
      toEvict.push([key, entry])
    }
  }
  for (const [key, entry] of toEvict) {
    workdirManagers.delete(key)
    for (const sid of entry.sessions) {
      if (sessionToWorkdir.get(sid) === key) {
        sessionToWorkdir.delete(sid)
      }
    }
  }
  await Promise.all(toEvict.map(([, entry]) => entry.manager.shutdown()))
  if (workdirManagers.size === 0) {
    stopIdleSweeper()
  }
  return toEvict.length
}

/**
 * Get or create a pooled LSP manager shared across all sessions working in the
 * same normalized directory.
 *
 * Keying by workdir instead of sessionId avoids spawning duplicate tsserver /
 * pyright / language-server processes for concurrent conversations on one repo.
 */
export function getLspManager(sessionId: string, workdir: string): LspManager {
  const key = normalizeWorkdir(workdir)

  const prevKey = sessionToWorkdir.get(sessionId)
  if (prevKey && prevKey !== key) {
    const prevEntry = workdirManagers.get(prevKey)
    prevEntry?.sessions.delete(sessionId)
  }

  let entry = workdirManagers.get(key)
  if (!entry) {
    entry = {
      workdir: key,
      manager: new LspManager(workdir, `pool:${key}`),
      sessions: new Set(),
      lastUsedAt: Date.now(),
    }
    workdirManagers.set(key, entry)
    startIdleSweeper()
  } else {
    entry.lastUsedAt = Date.now()
  }

  entry.sessions.add(sessionId)
  sessionToWorkdir.set(sessionId, key)
  return entry.manager
}

/**
 * Detach a session from its pooled LSP manager, shutting down the underlying
 * servers once no other session shares that workdir.
 */
export async function shutdownLspManager(sessionId: string): Promise<void> {
  const key = sessionToWorkdir.get(sessionId)
  if (!key) return
  sessionToWorkdir.delete(sessionId)

  const entry = workdirManagers.get(key)
  if (!entry) return
  entry.sessions.delete(sessionId)

  if (entry.sessions.size === 0) {
    workdirManagers.delete(key)
    await entry.manager.shutdown()
    if (workdirManagers.size === 0) {
      stopIdleSweeper()
    }
  }
}

/**
 * Shutdown all pooled LSP managers.
 */
export async function shutdownAllLspManagers(): Promise<void> {
  stopIdleSweeper()
  const entries = Array.from(workdirManagers.values())
  workdirManagers.clear()
  sessionToWorkdir.clear()
  await Promise.all(entries.map((entry) => entry.manager.shutdown()))
}

/** Pool diagnostics for monitoring and tests. */
export function getLspPoolStats(): { workdirs: number; sessions: number } {
  return { workdirs: workdirManagers.size, sessions: sessionToWorkdir.size }
}
