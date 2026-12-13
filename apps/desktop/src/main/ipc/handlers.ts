import { ipcMain, type BrowserWindow } from 'electron'
import { IpcChannels } from '@shared/ipc-contract'
import type {
  CookieEntry,
  DnsRecordType,
  DnsServerOption,
  HeaderRule,
  HostsOverrideEntry,
  LayoutRect,
  ManualRequest
} from '@shared/types'
import * as tabManager from '@main/browser/tabManager'
import * as repositories from '@main/db/repositories'
import * as dnsCache from '@main/dns/cache'
import { setDnsServer } from '@main/dns/resolver'
import { listHostsOverrides, saveHostsOverrides } from '@main/dns/hosts'
import * as cacheStore from '@main/cache/store'
import * as cookieJar from '@main/cookies/cookieJar'
import * as proxyRules from '@main/proxy/rules'
import * as proxyStats from '@main/proxy/stats'
import { applyProxyMode } from '@main/browser/tabManager'
import { proxyEvents } from '@main/proxy/server'
import { sendManualRequest } from '@main/network/manualClient'
import { lookupAllTypes } from '@main/dns/lookupAll'
import { isValidDnsTarget } from '@main/dns/target'
import { traceRoute } from '@main/network/routeTrace'
import { probeCache } from '@main/network/cacheProbe'
import { cancelIpTrace, runIpTrace } from '@main/network/ipTrace'
import { listNetworkLog } from '@main/network/logRepository'
import { clearNetworkLog, exportCsv, exportHar } from '@main/network/export'
import { auditSecurityHeaders } from '@main/analyzer/securityAudit'
import { detectServer } from '@main/analyzer/serverDetect'
import { loadSettings, saveSettings } from '@main/settings'

const VALID_DNS_TYPES: DnsRecordType[] = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'PTR']
/** Identifiant de requête annulable : court, alphanumérique (évite toute valeur exotique côté main). */
const REQUEST_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/
const VALID_DNS_SERVERS: DnsServerOption[] = ['system', 'google', 'cloudflare', 'lab']
const VALID_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`IPC invalide : ${message}`)
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * Enregistrement de tous les handlers IPC. Chaque entrée valide ses
 * paramètres avant d'agir : avec contextIsolation/sandbox activés, le
 * renderer ne peut PAS exécuter de code arbitraire côté main, mais il
 * reste une frontière de confiance (une page web compromise dans un
 * onglet ne doit jamais pouvoir, via ces canaux, s'échapper du modèle de
 * l'application) — donc on type-checke chaque argument avant utilisation.
 */
export function registerIpcHandlers(mainWindow: BrowserWindow): void {
  // --- Onglets --------------------------------------------------------------
  ipcMain.handle(IpcChannels.tabCreate, (_e, url?: unknown) => {
    assert(url === undefined || typeof url === 'string', 'url doit être une chaîne')
    return tabManager.createTab(typeof url === 'string' ? url : undefined)
  })
  ipcMain.handle(IpcChannels.tabClose, (_e, tabId: unknown) => {
    assert(typeof tabId === 'string', 'tabId doit être une chaîne')
    tabManager.closeTab(tabId)
  })
  ipcMain.handle(IpcChannels.tabActivate, (_e, tabId: unknown) => {
    assert(typeof tabId === 'string', 'tabId doit être une chaîne')
    tabManager.activateTab(tabId)
  })
  ipcMain.handle(IpcChannels.tabNavigate, (_e, tabId: unknown, url: unknown) => {
    assert(typeof tabId === 'string' && typeof url === 'string', 'tabId/url invalides')
    return tabManager.navigate(tabId, url)
  })
  ipcMain.handle(IpcChannels.tabGoBack, (_e, tabId: unknown) => {
    assert(typeof tabId === 'string', 'tabId invalide')
    tabManager.goBack(tabId)
  })
  ipcMain.handle(IpcChannels.tabGoForward, (_e, tabId: unknown) => {
    assert(typeof tabId === 'string', 'tabId invalide')
    tabManager.goForward(tabId)
  })
  ipcMain.handle(IpcChannels.tabReload, (_e, tabId: unknown, forceReload?: unknown) => {
    assert(typeof tabId === 'string', 'tabId invalide')
    tabManager.reload(tabId, Boolean(forceReload))
  })
  ipcMain.handle(IpcChannels.tabList, () => tabManager.listTabs())
  ipcMain.handle(IpcChannels.tabUpdateBounds, (_e, rect: unknown) => {
    assert(isPlainObject(rect), 'rect invalide')
    const r = rect as Record<string, unknown>
    assert(
      typeof r.x === 'number' && typeof r.y === 'number' && typeof r.width === 'number' && typeof r.height === 'number',
      'rect doit contenir x,y,width,height numériques'
    )
    tabManager.updateBounds(r as unknown as LayoutRect)
  })
  ipcMain.handle(IpcChannels.tabCertificate, (_e, tabId: unknown) => {
    assert(typeof tabId === 'string', 'tabId invalide')
    return tabManager.getCertificateInfoForTab(tabId)
  })

  tabManager.tabEvents.on('update', (state) => {
    if (mainWindow.isDestroyed()) return
    mainWindow.webContents.send(IpcChannels.tabEvent, state)
  })

  // --- Historique / favoris ---------------------------------------------------
  ipcMain.handle(IpcChannels.historyList, (_e, limit?: unknown) =>
    repositories.listHistory(typeof limit === 'number' ? limit : undefined)
  )
  ipcMain.handle(IpcChannels.historySearch, (_e, query: unknown) => {
    assert(typeof query === 'string', 'query invalide')
    return repositories.searchHistory(query)
  })
  ipcMain.handle(IpcChannels.historyClear, () => repositories.clearHistory())

  ipcMain.handle(IpcChannels.bookmarkAdd, (_e, url: unknown, title: unknown) => {
    assert(typeof url === 'string' && typeof title === 'string', 'url/title invalides')
    return repositories.addBookmark(url, title)
  })
  ipcMain.handle(IpcChannels.bookmarkRemove, (_e, id: unknown) => {
    assert(typeof id === 'number', 'id invalide')
    repositories.removeBookmark(id)
  })
  ipcMain.handle(IpcChannels.bookmarkList, () => repositories.listBookmarks())

  // --- Réseau / inspecteur ----------------------------------------------------
  ipcMain.handle(IpcChannels.networkList, (_e, tabId?: unknown) =>
    listNetworkLog(typeof tabId === 'string' ? tabId : undefined)
  )
  ipcMain.handle(IpcChannels.networkClear, () => clearNetworkLog())
  ipcMain.handle(IpcChannels.networkExportHar, () => exportHar())
  ipcMain.handle(IpcChannels.networkExportCsv, () => exportCsv())
  ipcMain.handle(IpcChannels.manualRequestSend, (_e, req: unknown) => {
    assert(isPlainObject(req), 'requête invalide')
    const r = req as Record<string, unknown>
    assert(typeof r.url === 'string' && VALID_METHODS.includes(String(r.method)), 'méthode/url invalides')
    const manual: ManualRequest = {
      method: r.method as ManualRequest['method'],
      url: r.url as string,
      headers: isPlainObject(r.headers) ? (r.headers as Record<string, string>) : {},
      body: typeof r.body === 'string' ? r.body : '',
      viaProxy: typeof r.viaProxy === 'boolean' ? r.viaProxy : true
    }
    // enforceGuard : seuls http/https, et jamais de réseau interne (hors boucle locale du lab).
    return sendManualRequest(manual, { enforceGuard: true })
  })

  proxyEvents.on('entry', (entry) => {
    if (mainWindow.isDestroyed()) return
    mainWindow.webContents.send(IpcChannels.networkEvent, entry)
  })

  // --- DNS ---------------------------------------------------------------------
  ipcMain.handle(IpcChannels.dnsLookup, (_e, hostname: unknown, type: unknown) => {
    assert(typeof hostname === 'string' && hostname.length > 0, 'hostname invalide')
    assert(VALID_DNS_TYPES.includes(type as DnsRecordType), 'type invalide')
    return dnsCache.lookupWithCache(hostname, type as DnsRecordType)
  })
  ipcMain.handle(IpcChannels.dnsLookupAll, (_e, target: unknown) => {
    assert(typeof target === 'string', 'cible DNS invalide')
    const trimmed = target.trim()
    assert(isValidDnsTarget(trimmed), 'nom de domaine ou adresse IP invalide')
    return lookupAllTypes(trimmed)
  })
  ipcMain.handle(IpcChannels.dnsCacheStats, () => dnsCache.getDnsCacheStats())
  ipcMain.handle(IpcChannels.dnsCacheClear, () => dnsCache.clearDnsCache())
  ipcMain.handle(IpcChannels.dnsSetServer, (_e, server: unknown) => {
    assert(VALID_DNS_SERVERS.includes(server as DnsServerOption), 'serveur DNS invalide')
    setDnsServer(server as DnsServerOption)
    saveSettings({ dnsServer: server as DnsServerOption })
  })
  ipcMain.handle(IpcChannels.dnsHostsList, () => listHostsOverrides())
  ipcMain.handle(IpcChannels.dnsHostsSave, (_e, entries: unknown) => {
    assert(Array.isArray(entries), 'entries doit être un tableau')
    for (const entry of entries as unknown[]) {
      assert(isPlainObject(entry), 'entrée hosts invalide')
      const e = entry as Record<string, unknown>
      assert(typeof e.hostname === 'string' && typeof e.ip === 'string', 'hostname/ip invalides')
    }
    saveHostsOverrides(entries as HostsOverrideEntry[])
  })

  // --- Tracé de route ------------------------------------------------------------
  ipcMain.handle(IpcChannels.routeTrace, (_e, url: unknown) => {
    assert(typeof url === 'string' && url.length > 0 && url.length <= 2048, 'url invalide')
    return traceRoute(url.trim())
  })
  ipcMain.handle(IpcChannels.routeTraceIp, (_e, ip: unknown, requestId: unknown) => {
    assert(typeof ip === 'string' && ip.length <= 45, 'adresse IP invalide')
    assert(typeof requestId === 'string' && REQUEST_ID_RE.test(requestId), 'requestId invalide')
    return runIpTrace(ip, requestId)
  })
  ipcMain.handle(IpcChannels.routeCancelIp, (_e, requestId: unknown) => {
    assert(typeof requestId === 'string' && REQUEST_ID_RE.test(requestId), 'requestId invalide')
    cancelIpTrace(requestId)
  })

  // --- Cache HTTP ---------------------------------------------------------------
  ipcMain.handle(IpcChannels.cacheList, () => cacheStore.listMeta())
  ipcMain.handle(IpcChannels.cacheStats, () => cacheStore.getStats())
  ipcMain.handle(IpcChannels.cacheClear, () => cacheStore.clearAll())
  ipcMain.handle(IpcChannels.cacheDeleteEntry, (_e, key: unknown) => {
    assert(typeof key === 'string', 'key invalide')
    cacheStore.deleteEntry(key)
  })

  ipcMain.handle(IpcChannels.cacheProbe, (_e, url: unknown) => {
    assert(typeof url === 'string' && url.length > 0 && url.length <= 2048, 'url invalide')
    return probeCache(url.trim())
  })

  // --- Cookies -------------------------------------------------------------------
  ipcMain.handle(IpcChannels.cookieList, () => cookieJar.listCookies())
  ipcMain.handle(IpcChannels.cookieUpsert, (_e, cookie: unknown) => {
    assert(isPlainObject(cookie), 'cookie invalide')
    const c = cookie as Record<string, unknown>
    assert(typeof c.domain === 'string' && typeof c.name === 'string', 'domain/name invalides')
    cookieJar.upsertCookie(cookie as Partial<CookieEntry> & { domain: string; name: string })
  })
  ipcMain.handle(IpcChannels.cookieDelete, (_e, id: unknown) => {
    assert(typeof id === 'number', 'id invalide')
    cookieJar.deleteCookie(id)
  })
  ipcMain.handle(IpcChannels.cookieClearDomain, (_e, domain: unknown) => {
    assert(typeof domain === 'string', 'domain invalide')
    cookieJar.clearCookiesForDomain(domain)
  })

  // --- Proxy -----------------------------------------------------------------------
  ipcMain.handle(IpcChannels.proxySettingsGet, () => loadSettings().proxy)
  ipcMain.handle(IpcChannels.proxySettingsSet, (_e, patch: unknown) => {
    assert(isPlainObject(patch), 'réglages invalides')
    const updated = saveSettings({ proxy: patch as never }).proxy
    applyProxyMode(updated.mode, updated.port)
    return updated
  })
  ipcMain.handle(IpcChannels.proxyStats, () => proxyStats.getProxyStats())
  ipcMain.handle(IpcChannels.proxyAddBlacklist, (_e, domain: unknown) => {
    assert(typeof domain === 'string' && domain.length > 0, 'domaine invalide')
    proxyRules.addToBlacklist(domain)
  })
  ipcMain.handle(IpcChannels.proxyRemoveBlacklist, (_e, domain: unknown) => {
    assert(typeof domain === 'string', 'domaine invalide')
    proxyRules.removeFromBlacklist(domain)
  })
  ipcMain.handle(IpcChannels.proxyAddHeaderRule, (_e, rule: unknown) => {
    assert(isPlainObject(rule), 'règle invalide')
    const r = rule as Record<string, unknown>
    assert(
      (r.action === 'set' || r.action === 'remove') &&
        (r.target === 'request' || r.target === 'response') &&
        typeof r.headerName === 'string',
      'règle d\'en-tête invalide'
    )
    return proxyRules.addHeaderRule(rule as Omit<HeaderRule, 'id'>)
  })
  ipcMain.handle(IpcChannels.proxyRemoveHeaderRule, (_e, id: unknown) => {
    assert(typeof id === 'string', 'id invalide')
    proxyRules.removeHeaderRule(id)
  })

  // --- Analyse serveur -------------------------------------------------------------
  ipcMain.handle(IpcChannels.analyzerServerInfo, (_e, tabId: unknown) => {
    assert(typeof tabId === 'string', 'tabId invalide')
    const headers = tabManager.getLastDocumentHeaders(tabId)
    return headers ? detectServer(headers, '1.1') : null
  })
  ipcMain.handle(IpcChannels.analyzerSecurityAudit, (_e, tabId: unknown) => {
    assert(typeof tabId === 'string', 'tabId invalide')
    const headers = tabManager.getLastDocumentHeaders(tabId)
    return headers ? auditSecurityHeaders(headers) : null
  })

  // --- Paramètres --------------------------------------------------------------------
  ipcMain.handle(IpcChannels.settingsGet, () => loadSettings())
  ipcMain.handle(IpcChannels.settingsSet, (_e, patch: unknown) => {
    assert(isPlainObject(patch), 'réglages invalides')
    const next = saveSettings(patch as never)
    applyProxyMode(next.proxy.mode, next.proxy.port)
    return next
  })
}
