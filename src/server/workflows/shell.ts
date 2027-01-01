/**
 * Shell command execution for workflow shell steps.
 */

import { checkAborted, spawnShellProcess } from '../utils/shell.js'
import { terminateProcessTree } from '../utils/process-tree.js'
import { createUtf8StreamDecoder } from '../utils/utf8.js'
import { BoundedTextCapture } from '../utils/bounded-capture.js'

export interface ShellResult {
  exitCode: number
  stdout: string
  stderr: string
  success: boolean
}

export interface ShellOptions {
  /** Extra environment variables merged into the child's environment. */
  env?: Record<string, string>
}

/**
 * Execute a shell command with timeout and abort support.
 * Returns the exit code, stdout, and stderr.
 */
export async function executeShellCommand(
  command: string,
  cwd: string,
  timeout: number,
  signal?: AbortSignal,
  options?: ShellOptions,
): Promise<ShellResult> {
  if (checkAborted(signal)) {
    throw new Error('Aborted')
  }
  const proc = await spawnShellProcess(command, cwd, signal, false, options?.env)
  return new Promise((resolve, reject) => {
    // Bounded capture: a workflow shell step gets the same memory guarantee as
    // run_command — head + rolling tail, never an ever-growing chunk array.
    const stdoutCapture = new BoundedTextCapture()
    const stderrCapture = new BoundedTextCapture()
    const stdoutDecoder = createUtf8StreamDecoder()
    const stderrDecoder = createUtf8StreamDecoder()
    let killed = false

    const collect = () => ({
      stdout: stdoutCapture.toString() + stdoutDecoder.end(),
      stderr: stderrCapture.toString() + stderrDecoder.end(),
    })

    const timer = setTimeout(() => {
      killed = true
      void terminateProcessTree(proc)
      const out = collect()
      resolve({
        exitCode: 1,
        stdout: out.stdout,
        stderr: out.stderr + '\nCommand timed out',
        success: false,
      })
    }, timeout)

    const onAbort = () => {
      if (!killed) {
        killed = true
        void terminateProcessTree(proc, { immediate: true })
        clearTimeout(timer)
        reject(new Error('Aborted'))
      }
    }
    signal?.addEventListener('abort', onAbort)

    proc.stdout?.on('data', (data: Buffer) => {
      stdoutCapture.append(stdoutDecoder.write(data))
    })
    proc.stderr?.on('data', (data: Buffer) => {
      stderrCapture.append(stderrDecoder.write(data))
    })

    proc.on('close', (code) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      if (killed) return
      const exitCode = code ?? 1
      resolve({
        exitCode,
        ...collect(),
        success: exitCode === 0,
      })
    })

    proc.on('error', (err) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      if (killed) return
      resolve({ exitCode: 1, stdout: stdoutCapture.toString(), stderr: err.message, success: false })
    })
  })
}
