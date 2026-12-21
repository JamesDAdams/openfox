export interface ApmInstallLink {
  repoRef: string
  name?: string
}

/**
 * Parse the `?apmInstall=<repoRef>[&apmName=<name>]` deep link used by external
 * package sites to hand an APM package over to OpenFox.
 */
export function parseApmInstallLink(search: string): ApmInstallLink | null {
  const params = new URLSearchParams(search)
  const rawRef = params.get('apmInstall')
  const repoRef = rawRef?.trim()
  if (!repoRef) return null
  if (/[\s\0\r\n]/.test(repoRef) || repoRef.startsWith('-')) return null
  const name = params.get('apmName')?.trim()
  return name ? { repoRef, name } : { repoRef }
}

/** Remove the deep link params from the address bar without reloading. */
export function clearApmInstallLink(): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (!url.searchParams.has('apmInstall') && !url.searchParams.has('apmName')) return
  url.searchParams.delete('apmInstall')
  url.searchParams.delete('apmName')
  const search = url.searchParams.toString()
  window.history.replaceState(window.history.state, '', `${url.pathname}${search ? `?${search}` : ''}${url.hash}`)
}
