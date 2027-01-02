#!/usr/bin/env node
const MIN_HEAP_MB = 6_144
const DEFAULT_HEAP_MB = 8_192

function getCurrentHeapMB(): number {
  const arg = process.execArgv.find((a) => a.startsWith('--max-old-space-size='))
  if (arg) return Number.parseInt(arg.split('=')[1]!, 10)
  const m = (process.env['NODE_OPTIONS'] ?? '').match(/--max-old-space-size=(\d+)/)
  return m ? Number.parseInt(m[1]!, 10) : 0
}

const currentHeap = getCurrentHeapMB()
if (currentHeap < MIN_HEAP_MB && !process.env['OPENFOX_HEAP_INCREASED']) {
  const { spawnSync } = await import('node:child_process')
  const { totalmem } = await import('node:os')
  const heapMB = Math.min(DEFAULT_HEAP_MB, Math.max(4_096, Math.floor((totalmem() / (1024 * 1024)) * 0.55)))
  const env: Record<string, string | undefined> = { ...process.env, OPENFOX_HEAP_INCREASED: '1' }
  const cleanNodeOptions = (env['NODE_OPTIONS'] ?? '').replace(/--max-old-space-size=\d+/g, '').trim()
  env['NODE_OPTIONS'] = cleanNodeOptions || undefined
  const scriptPath = process.argv[1] as string
  const result = spawnSync(
    process.execPath,
    ['--max-old-space-size=' + heapMB, ...process.execArgv, scriptPath, ...process.argv.slice(2)],
    { stdio: 'inherit', env: env as Record<string, string>, windowsHide: true },
  )
  process.exit(result.status ?? 0)
}

import { runCli } from './main.js'
import { configureLogFile } from '../server/utils/log-file.js'
import { installCrashGuard } from '../server/utils/crash-guard.js'
import { logger } from '../server/utils/logger.js'
import { isServiceMode } from '../server/utils/self-restart.js'
import { runSupervisor } from './supervisor.js'

const mode = (process.env['OPENFOX_MODE'] ?? 'production') as 'production' | 'development' | 'test'

// Crash evidence must exist before anything else loads: a throw during plugin
// loading, in a timer, or in a listener would otherwise kill the process silently.
configureLogFile(mode)
installCrashGuard()

/** First non-flag argument (a CLI subcommand), skipping option values. */
function getSubcommand(args: string[]): string | undefined {
  const valueTaking = new Set(['--port', '-p', '--password', '--channel', '--registry'])
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (valueTaking.has(arg)) {
      i++
      continue
    }
    if (arg.startsWith('-')) continue
    return arg
  }
  return undefined
}

const args = process.argv.slice(2)
const supervisedChild = process.env['OPENFOX_SUPERVISED'] === '1'
const asksForInfo = args.some((a) => a === '--help' || a === '-h' || a === '--version' || a === '-v')
// Only the server (`openfox` with no subcommand and no info flag) is supervised:
// subcommands are one-shot and must not be relaunched. tsx watch (dev), systemd
// (service) and the harnesses own their own restart, and a supervised child
// would loop.
const shouldSupervise =
  !supervisedChild &&
  !asksForInfo &&
  mode !== 'test' &&
  !isServiceMode() &&
  process.env['OPENFOX_DEV'] !== 'true' &&
  process.env['OPENFOX_NO_SUPERVISOR'] !== '1' &&
  getSubcommand(args) === undefined

if (shouldSupervise) {
  runSupervisor()
    .then((code) => process.exit(code))
    .catch((error) => {
      logger.error('Supervisor failed', { error: error instanceof Error ? error.message : String(error) })
      process.exit(1)
    })
} else {
  runCli({ mode }).catch((error) => {
    logger.error('CLI fatal error', { error: error instanceof Error ? error.message : String(error) })
    process.exit(1)
  })
}
