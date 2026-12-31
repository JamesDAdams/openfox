import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join, dirname, basename } from 'node:path'
import { createHash, privateDecrypt, createPublicKey, constants } from 'node:crypto'
import { getRuntimeConfig } from './runtime-config.js'
import type { Mode } from '../cli/main.js'

function getAuthConfigPath(): string {
  const configDir = getRuntimeConfig()
  const mode: Mode =
    configDir.mode === 'development' ? 'development' : configDir.mode === 'test' ? 'test' : 'production'

  if (mode === 'test') {
    const cwd = process.cwd()
    const base = basename(cwd) === 'e2e' ? cwd : join(cwd, 'e2e')
    const testAuthPath = join(base, '.openfox-test', 'auth.json')
    return testAuthPath
  }

  const home = process.env['HOME'] || process.env['USERPROFILE'] || ''
  const basePath = process.env['XDG_CONFIG_HOME'] || `${home}/.config`

  const suffix = mode === 'development' ? '-dev' : ''

  return `${basePath}/openfox${suffix}/auth.json`
}

function getKeyPath(): string {
  const authPath = getAuthConfigPath()
  const dir = dirname(authPath)
  return join(dir, 'auth.key')
}

export interface AuthConfig {
  strategy: 'local' | 'network'
  encryptedPassword: string | null
  sessionKey?: string
}

let cachedAuth: AuthConfig | null = null
let cachedPrivateKey: string | null = null

export function resetAuthCache(): void {
  cachedAuth = null
  cachedPrivateKey = null
}

async function loadPrivateKey(): Promise<string> {
  if (cachedPrivateKey) {
    return cachedPrivateKey
  }

  const keyPath = getKeyPath()
  const keyDir = dirname(keyPath)

  try {
    cachedPrivateKey = await readFile(keyPath, 'utf-8')
    return cachedPrivateKey
  } catch {
    const { privateKey } = await import('node:crypto').then((c) =>
      c.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
        publicKeyEncoding: { type: 'spki', format: 'pem' },
      }),
    )

    await mkdir(keyDir, { recursive: true })
    await writeFile(keyPath, privateKey, { mode: 0o600 })

    cachedPrivateKey = privateKey
    return privateKey
  }
}

export async function loadServerAuthConfig(): Promise<AuthConfig | null> {
  const configDir = getRuntimeConfig()
  const isTestMode = configDir.mode === 'test'

  if (!isTestMode) {
    if (cachedAuth) {
      return cachedAuth
    }
  }

  try {
    const authPath = getAuthConfigPath()
    const data = await readFile(authPath, 'utf-8')
    const authConfig = JSON.parse(data)
    cachedAuth = authConfig
    return authConfig
  } catch {
    return null
  }
}

export function getAuthConfig(): AuthConfig | null {
  return cachedAuth
}

export function hashPassword(password: string): string {
  return createHash('sha256').update(password).digest('hex')
}

function decryptPassword(privateKey: string, encryptedPassword: string): Buffer | null {
  const data = Buffer.from(encryptedPassword, 'base64')
  try {
    return privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, data)
  } catch {
    try {
      return privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_PADDING }, data)
    } catch {
      try {
        const raw = privateDecrypt({ key: privateKey, padding: constants.RSA_NO_PADDING }, data)
        const start = raw[0] === 0 ? 2 : raw[0] === 2 ? 1 : -1
        if (start === -1) return null
        for (let i = start; i < raw.length; i++) {
          if (raw[i] === 0) {
            return raw.subarray(i + 1)
          }
        }
        return null
      } catch {
        return null
      }
    }
  }
}

export function requiresAuth(): boolean {
  return cachedAuth?.strategy === 'network'
}

export function hasPassword(): boolean {
  return cachedAuth?.encryptedPassword != null && cachedAuth.encryptedPassword.length > 0
}

export async function verifyPassword(password: string): Promise<boolean> {
  const encryptedPassword = cachedAuth?.encryptedPassword
  if (!encryptedPassword) return false

  const privateKey = await loadPrivateKey()

  const decrypted = decryptPassword(privateKey, encryptedPassword)
  return decrypted?.toString() === password
}

async function signMessage(privateKey: string, message: string): Promise<string> {
  const { createSign } = await import('node:crypto')
  const sign = createSign('SHA256')
  sign.update(message)
  sign.end()
  return sign.sign(privateKey, 'base64')
}

/** Decrypt the stored password, or null when none is configured. */
async function decryptStoredPassword(encryptedPassword: string): Promise<string | null> {
  const privateKey = await loadPrivateKey()
  const decrypted = decryptPassword(privateKey, encryptedPassword)
  return decrypted ? decrypted.toString() : null
}

async function currentTokenFor(mint: (password: string) => Promise<string>): Promise<string | null> {
  const auth = getAuthConfig()
  if (!auth?.encryptedPassword) return null
  const password = await decryptStoredPassword(auth.encryptedPassword)
  return password === null ? null : mint(password)
}

async function verifyPasswordSigned(
  encryptedPassword: string,
  token: string,
  messageForHash: (hash: string) => string,
): Promise<boolean> {
  const privateKey = await loadPrivateKey()
  const password = await decryptStoredPassword(encryptedPassword)
  if (password === null) return false
  return verifySigned(privateKey, messageForHash(hashPassword(password)), token)
}

export async function tokenFromPassword(password: string): Promise<string> {
  return signMessage(await loadPrivateKey(), hashPassword(password))
}

/**
 * Dedicated credential for plugin iframe panel proxy navigations, bound to one
 * plugin. Signed with the same key but over a distinct message, so it can never
 * be replayed as an x-session-token header on the rest of the API.
 */
export async function panelTokenFromPassword(password: string, pluginId: string): Promise<string> {
  return signMessage(await loadPrivateKey(), `panel:${pluginId}:${hashPassword(password)}`)
}

/**
 * Compute a fresh valid session token for the currently configured password,
 * or null when no password is configured (local mode). Used by the MCP
 * self-bootstrap so a session can connect to this very server.
 */
export function currentSessionToken(): Promise<string | null> {
  return currentTokenFor(tokenFromPassword)
}

export async function isValidToken(token: string): Promise<boolean> {
  if (!cachedAuth?.encryptedPassword) return false
  return verifyPasswordSigned(cachedAuth.encryptedPassword, token, (hash) => hash)
}

/** Verify a panel token bound to `pluginId`; never valid as a session token. */
export async function isValidPanelToken(token: string, pluginId: string): Promise<boolean> {
  if (!cachedAuth?.encryptedPassword) return false
  return verifyPasswordSigned(cachedAuth.encryptedPassword, token, (hash) => `panel:${pluginId}:${hash}`)
}

/**
 * Mint the current panel token for one plugin, or null when no password is
 * configured (local mode — the proxy needs no credential there).
 */
export function currentPanelToken(pluginId: string): Promise<string | null> {
  return currentTokenFor((password) => panelTokenFromPassword(password, pluginId))
}

async function verifySigned(privateKey: string, message: string, token: string): Promise<boolean> {
  const { createVerify } = await import('node:crypto')
  const verify = createVerify('SHA256')
  verify.update(message)
  verify.end()
  return verify.verify(createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }), token, 'base64')
}
