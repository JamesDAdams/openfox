import { useEffect, useState } from 'react'
import { useT } from '../../../hooks/useT'
import { useSetting } from '../../../hooks/useSetting'
import { SETTINGS_KEYS, setSetting } from '../../../lib/resources'
import { Button } from '../../shared/Button'
import { ConfirmModal } from '../../shared/ConfirmModal'
import { ArrowLeftIcon, TrashIcon } from '../../shared/icons'
import type { DesktopBrowserCookieSummary, DesktopBrowserRule } from '../../../types/desktop'

function parseRules(raw: string): DesktopBrowserRule[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is { mode: 'allow' | 'deny'; pattern: string } =>
          Boolean(item) &&
          typeof item === 'object' &&
          ((item as { mode?: unknown }).mode === 'allow' || (item as { mode?: unknown }).mode === 'deny') &&
          typeof (item as { pattern?: unknown }).pattern === 'string',
      )
      .map((item) => ({ mode: item.mode, pattern: item.pattern }))
  } catch {
    return []
  }
}

interface RuleListCardProps {
  title: string
  description: string
  rules: DesktopBrowserRule[]
  onChange: (next: DesktopBrowserRule[]) => void
  placeholder: string
  testId: string
}

function RuleListCard({ title, description, rules, onChange, placeholder, testId }: RuleListCardProps) {
  const t = useT()

  const addRule = () => {
    onChange([...rules, { mode: 'allow', pattern: '' }])
  }

  const updateRule = (index: number, patch: Partial<DesktopBrowserRule>) => {
    onChange(rules.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)))
  }

  const removeRule = (index: number) => {
    onChange(rules.filter((_, i) => i !== index))
  }

  return (
    <div data-testid={testId} className="rounded-lg border border-border bg-bg-secondary p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-medium text-text-primary">{title}</h4>
          <p className="text-xs text-text-muted mt-0.5">{description}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={addRule}>
          {t({ en: 'Add', fr: 'Ajouter' })}
        </Button>
      </div>

      {rules.length > 0 && (
        <div className="space-y-2">
          {rules.map((rule, index) => (
            <div key={index} className="flex items-center gap-2">
              <select
                value={rule.mode}
                onChange={(e) => updateRule(index, { mode: e.target.value === 'deny' ? 'deny' : 'allow' })}
                aria-label={t({ en: 'Rule mode', fr: 'Mode de règle' })}
                className="px-2.5 py-1.5 text-xs rounded-md bg-bg-primary border border-border text-text-primary focus:outline-none focus:ring-1 focus:ring-accent-primary shrink-0"
              >
                <option value="allow">{t({ en: 'Allow', fr: 'Autoriser' })}</option>
                <option value="deny">{t({ en: 'Deny', fr: 'Bloquer' })}</option>
              </select>
              <input
                type="text"
                value={rule.pattern}
                onChange={(e) => updateRule(index, { pattern: e.target.value })}
                placeholder={placeholder}
                aria-label={t({ en: 'URL pattern', fr: 'Motif URL' })}
                className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-md bg-bg-primary border border-border text-text-primary focus:outline-none focus:ring-1 focus:ring-accent-primary font-mono"
              />
              <button
                type="button"
                onClick={() => removeRule(index)}
                aria-label={t({ en: 'Remove rule', fr: 'Supprimer la règle' })}
                className="p-1.5 rounded text-text-muted hover:text-accent-error hover:bg-accent-error/10 transition-colors shrink-0"
              >
                <TrashIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function BrowserTab() {
  const t = useT()
  const browser = typeof window !== 'undefined' ? window.openfoxDesktop?.browser : undefined

  const openLinksInRaw = useSetting(SETTINGS_KEYS.BROWSER_OPEN_LINKS_IN, 'builtin').value
  const openLinksIn: 'external' | 'builtin' = openLinksInRaw === 'external' ? 'external' : 'builtin'
  const downloadLocationSetting = useSetting(SETTINGS_KEYS.BROWSER_DOWNLOAD_LOCATION, '').value
  const executeRulesRaw = useSetting(SETTINGS_KEYS.BROWSER_EXECUTE_URL_RULES, '[]').value
  const downloadRulesRaw = useSetting(SETTINGS_KEYS.BROWSER_DOWNLOAD_FILE_RULES, '[]').value

  const [view, setView] = useState<'main' | 'permissions' | 'cookies'>('main')
  const [defaultDownloadsPath, setDefaultDownloadsPath] = useState('')
  const [executeRules, setExecuteRules] = useState<DesktopBrowserRule[]>(() => parseRules(executeRulesRaw))
  const [downloadRules, setDownloadRules] = useState<DesktopBrowserRule[]>(() => parseRules(downloadRulesRaw))
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [cookies, setCookies] = useState<DesktopBrowserCookieSummary[]>([])
  const [loadingCookies, setLoadingCookies] = useState(false)

  useEffect(() => {
    setExecuteRules(parseRules(executeRulesRaw))
  }, [executeRulesRaw])

  useEffect(() => {
    setDownloadRules(parseRules(downloadRulesRaw))
  }, [downloadRulesRaw])

  useEffect(() => {
    if (!browser?.getDefaultDownloadLocation) return
    let cancelled = false
    void browser
      .getDefaultDownloadLocation()
      .then((dir) => {
        if (!cancelled && dir) setDefaultDownloadsPath(dir)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [browser])

  const flash = (msg: string) => {
    setStatusMessage(msg)
    setTimeout(() => setStatusMessage(null), 3500)
  }

  const syncDesktop = (patch: {
    openLinksIn?: 'external' | 'builtin'
    downloadLocation?: string
    downloadFileRules?: DesktopBrowserRule[]
  }) => {
    browser?.syncSettings?.({
      openLinksIn,
      downloadLocation: downloadLocationSetting,
      downloadFileRules: downloadRules,
      ...patch,
    })
  }

  const handleOpenLinksInChange = (next: 'external' | 'builtin') => {
    void setSetting(SETTINGS_KEYS.BROWSER_OPEN_LINKS_IN, next)
    syncDesktop({ openLinksIn: next })
  }

  const handlePickDownloadLocation = async () => {
    if (!browser?.pickDownloadLocation) return
    const selected = await browser.pickDownloadLocation()
    if (!selected) return
    void setSetting(SETTINGS_KEYS.BROWSER_DOWNLOAD_LOCATION, selected)
    syncDesktop({ downloadLocation: selected })
  }

  const handleExecuteRulesChange = (next: DesktopBrowserRule[]) => {
    setExecuteRules(next)
    void setSetting(SETTINGS_KEYS.BROWSER_EXECUTE_URL_RULES, JSON.stringify(next))
  }

  const handleDownloadRulesChange = (next: DesktopBrowserRule[]) => {
    setDownloadRules(next)
    void setSetting(SETTINGS_KEYS.BROWSER_DOWNLOAD_FILE_RULES, JSON.stringify(next))
    syncDesktop({ downloadFileRules: next })
  }

  const handleClearData = async () => {
    setConfirmClearOpen(false)
    if (!browser?.clearBrowsingData) return
    await browser.clearBrowsingData()
    setCookies([])
    flash(t({ en: 'Browsing data cleared.', fr: 'Données de navigation effacées.' }))
  }

  const openManageCookies = async () => {
    setView('cookies')
    if (!browser?.listCookies) return
    setLoadingCookies(true)
    try {
      setCookies(await browser.listCookies())
    } finally {
      setLoadingCookies(false)
    }
  }

  const handleClearDomain = async (domain: string) => {
    if (!browser?.clearDomainCookies) return
    await browser.clearDomainCookies(domain)
    setCookies((prev) => prev.filter((item) => item.domain !== domain))
  }

  const renderSubViewHeader = (title: string) => (
    <>
      <button
        type="button"
        onClick={() => setView('main')}
        className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary transition-colors"
      >
        <ArrowLeftIcon className="w-3.5 h-3.5" />
        <span>{t({ en: 'Back', fr: 'Retour' })}</span>
      </button>
      <h3 className="text-base font-semibold text-text-primary">{title}</h3>
    </>
  )

  if (view === 'permissions') {
    return (
      <div className="space-y-4">
        {renderSubViewHeader(t({ en: 'Browser Actuation Permissions', fr: 'Autorisations du navigateur agent' }))}

        <RuleListCard
          testId="browser-execute-url-rules"
          title={t({ en: 'Execute URLs', fr: 'Accès aux URLs' })}
          description={t({
            en: 'Allow/deny agent browser actuation access to specific URLs.',
            fr: 'Autorisez ou bloquez l’accès de l’agent navigateur à certaines URLs.',
          })}
          rules={executeRules}
          onChange={handleExecuteRulesChange}
          placeholder={t({ en: 'localhost or *.example.com', fr: 'localhost ou *.example.com' })}
        />

        <RuleListCard
          testId="browser-download-file-rules"
          title={t({ en: 'Download files', fr: 'Téléchargement de fichiers' })}
          description={t({
            en: 'Allow/deny agent browser file downloads from specific sites.',
            fr: 'Autorisez ou bloquez les téléchargements du navigateur depuis certains sites.',
          })}
          rules={downloadRules}
          onChange={handleDownloadRulesChange}
          placeholder={t({ en: 'github.com or *.example.com', fr: 'github.com ou *.example.com' })}
        />
      </div>
    )
  }

  if (view === 'cookies') {
    return (
      <div className="space-y-4">
        {renderSubViewHeader(t({ en: 'Site Cookies & Data', fr: 'Cookies et données des sites' }))}

        <div className="rounded-lg border border-border bg-bg-secondary divide-y divide-border">
          {loadingCookies ? (
            <div className="p-4 text-xs text-text-muted">
              {t({ en: 'Loading site data…', fr: 'Chargement des données…' })}
            </div>
          ) : cookies.length === 0 ? (
            <div className="p-4 text-xs text-text-muted">
              {t({
                en: 'No stored cookies in the built-in browser.',
                fr: 'Aucun cookie enregistré dans le navigateur intégré.',
              })}
            </div>
          ) : (
            cookies.map((entry) => (
              <div key={entry.domain} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="font-mono text-text-primary truncate">{entry.domain}</div>
                  <div className="text-text-muted">
                    {t({ en: '{{count}} cookie(s)', fr: '{{count}} cookie(s)' }, { count: String(entry.count) })}
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={() => void handleClearDomain(entry.domain)}>
                  {t({ en: 'Remove', fr: 'Supprimer' })}
                </Button>
              </div>
            ))
          )}
        </div>
      </div>
    )
  }

  const displayedDownloadPath =
    downloadLocationSetting ||
    defaultDownloadsPath ||
    t({ en: 'System Downloads folder', fr: 'Dossier Téléchargements du système' })

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold text-text-primary">{t({ en: 'Browser', fr: 'Navigateur' })}</h3>
        <p className="text-sm text-text-muted mt-1">
          {t({
            en: 'Configure built-in browser, link opening, and browser agent preferences.',
            fr: 'Configurez le navigateur intégré, l’ouverture des liens et les préférences de l’agent navigateur.',
          })}
        </p>
      </div>

      {statusMessage && (
        <div className="px-3 py-2 rounded-md bg-bg-secondary border border-border text-xs text-accent-primary">
          {statusMessage}
        </div>
      )}

      {/* Built-in Browser card */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
          {t({ en: 'Built-in Browser', fr: 'Navigateur intégré' })}
        </h4>
        <div className="rounded-lg border border-border bg-bg-secondary divide-y divide-border">
          {/* Open links in */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-text-primary">
                {t({ en: 'Open links in', fr: 'Ouvrir les liens dans' })}
              </div>
              <p className="text-xs text-text-muted mt-0.5">
                {t({
                  en: 'Choose where links open by default when clicked.',
                  fr: 'Choisissez où les liens s’ouvrent par défaut au clic.',
                })}
              </p>
            </div>
            <div
              role="group"
              aria-label={t({ en: 'Open links in', fr: 'Ouvrir les liens dans' })}
              className="inline-flex rounded-lg border border-border bg-bg-primary p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => handleOpenLinksInChange('external')}
                className={`px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                  openLinksIn === 'external'
                    ? 'bg-bg-tertiary text-text-primary font-medium'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                {t({ en: 'External Browser', fr: 'Navigateur externe' })}
              </button>
              <button
                type="button"
                onClick={() => handleOpenLinksInChange('builtin')}
                className={`px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                  openLinksIn === 'builtin'
                    ? 'bg-bg-tertiary text-text-primary font-medium'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                {t({ en: 'Built-in Browser', fr: 'Navigateur intégré' })}
              </button>
            </div>
          </div>

          {/* Download location */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-text-primary">
                {t({ en: 'Download location', fr: 'Emplacement des téléchargements' })}
              </div>
              <p className="text-xs text-text-muted mt-0.5">
                {t({
                  en: 'Folder where files downloaded in the built-in browser are saved.',
                  fr: 'Dossier où sont enregistrés les fichiers téléchargés dans le navigateur intégré.',
                })}
              </p>
              <div className="text-xs font-mono text-text-secondary mt-1 truncate" title={displayedDownloadPath}>
                {displayedDownloadPath}
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              disabled={!browser?.pickDownloadLocation}
              onClick={() => void handlePickDownloadLocation()}
            >
              {t({ en: 'Change…', fr: 'Modifier…' })}
            </Button>
          </div>

          {/* Browsing data */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-text-primary">
                {t({ en: 'Browsing data', fr: 'Données de navigation' })}
              </div>
              <p className="text-xs text-text-muted mt-0.5">
                {t({
                  en: 'Clear history, cookies and site data from the built-in browser, or manage cookies for each site.',
                  fr: 'Effacez l’historique, les cookies et les données du navigateur intégré, ou gérez les cookies par site.',
                })}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                disabled={!browser?.listCookies}
                onClick={() => void openManageCookies()}
              >
                {t({ en: 'Manage', fr: 'Gérer' })}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!browser?.clearBrowsingData}
                onClick={() => setConfirmClearOpen(true)}
              >
                {t({ en: 'Clear', fr: 'Effacer' })}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Browser Subagent / Agent card */}
      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
          {t({ en: 'Browser Agent', fr: 'Agent navigateur' })}
        </h4>
        <div className="rounded-lg border border-border bg-bg-secondary p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium text-text-primary">
              {t({ en: 'Browser actuation rules', fr: 'Règles d’action du navigateur' })}
            </div>
            <p className="text-xs text-text-muted mt-0.5">
              {t({
                en: 'Configure allowed and denied URLs for the browser agent. It runs in the built-in browser, so no separate browser install is needed.',
                fr: 'Configurez les URLs autorisées et bloquées pour l’agent navigateur. Il s’exécute dans le navigateur intégré, sans installation séparée.',
              })}
            </p>
          </div>
          <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setView('permissions')}>
            {t({ en: 'Edit', fr: 'Modifier' })}
          </Button>
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={() => void handleClearData()}
        title={t({ en: 'Clear browsing data', fr: 'Effacer les données de navigation' })}
        confirmLabel={t({ en: 'Clear data', fr: 'Effacer' })}
        confirmVariant="danger"
        message={t({
          en: 'Clear all cookies, cache, and site storage from the built-in browser? You will be signed out of websites opened there.',
          fr: 'Effacer tous les cookies, le cache et le stockage local du navigateur intégré ? Vous serez déconnecté des sites ouverts.',
        })}
      />
    </div>
  )
}
