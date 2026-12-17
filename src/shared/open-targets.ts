export const OPEN_TARGET_IDS = ['folder', 'vscode', 'xcode', 'android-studio', 'intellij', 'terminal'] as const

export type OpenTargetId = (typeof OPEN_TARGET_IDS)[number]

export interface OpenTarget {
  id: OpenTargetId
  label: string
  available: boolean
}

export function isOpenTargetId(value: unknown): value is OpenTargetId {
  return typeof value === 'string' && (OPEN_TARGET_IDS as readonly string[]).includes(value)
}
