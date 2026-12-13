import type {
  AppSettings,
  BookmarkEntry,
  CacheEntryMeta,
  CacheStats,
  CertificateInfo,
  CookieEntry,
  DnsCacheStats,
  DnsFullReport,
  DnsLookupResult,
  DnsServerOption,
  HeaderRule,
  HistoryEntry,
  HostsOverrideEntry,
  IpTrace,
  LayoutRect,
  ManualRequest,
  ManualResponse,
  NetworkLogEntry,
  ProxyStats,
  RouteTrace,
  CacheProbeResult,
  SecurityAuditResult,
  ServerInfo,
  TabState
} from './types'

/**
 * Noms des canaux IPC. Centralisés ici pour éviter toute faute de frappe
 * entre main/preload/renderer (un canal mal orthographié échouerait
 * silencieusement sans ce fichier unique de référence).
 */
export const IpcChannels = {
  // Onglets / navigation
  tabCreate: 'tabs:create',
  tabClose: 'tabs:close',
  tabActivate: 'tabs:activate',
  tabNavigate: 'tabs:navigate',
  tabGoBack: 'tabs:back',
  tabGoForward: 'tabs:forward',
  tabReload: 'tabs:reload',
  tabList: 'tabs:list',
  tabUpdateBounds: 'tabs:update-bounds',
  tabCertificate: 'tabs:certificate',
  tabEvent: 'tabs:event',

  // Historique / favoris
  historyList: 'history:list',
  historySearch: 'history:search',
  historyClear: 'history:clear',
  bookmarkAdd: 'bookmarks:add',
  bookmarkRemove: 'bookmarks:remove',
  bookmarkList: 'bookmarks:list',

  // Réseau / inspecteur
  networkList: 'network:list',
  networkClear: 'network:clear',
  networkExportHar: 'network:export-har',
  networkExportCsv: 'network:export-csv',
  networkEvent: 'network:event',
  manualRequestSend: 'network:manual-send',

  // DNS
  dnsLookup: 'dns:lookup',
  dnsLookupAll: 'dns:lookup-all',
  dnsCacheStats: 'dns:cache-stats',
  dnsCacheClear: 'dns:cache-clear',
  dnsSetServer: 'dns:set-server',
  dnsHostsList: 'dns:hosts-list',
  dnsHostsSave: 'dns:hosts-save',

  // Tracé de route
  routeTrace: 'route:trace',
  routeTraceIp: 'route:trace-ip',
  routeCancelIp: 'route:cancel-ip',

  // Cache HTTP
  cacheList: 'cache:list',
  cacheStats: 'cache:stats',
  cacheClear: 'cache:clear',
  cacheDeleteEntry: 'cache:delete-entry',
  cacheProbe: 'cache:probe',

  // Cookies
  cookieList: 'cookies:list',
  cookieUpsert: 'cookies:upsert',
  cookieDelete: 'cookies:delete',
  cookieClearDomain: 'cookies:clear-domain',

  // Proxy
  proxySettingsGet: 'proxy:settings-get',
  proxySettingsSet: 'proxy:settings-set',
  proxyStats: 'proxy:stats',
  proxyAddBlacklist: 'proxy:add-blacklist',
  proxyRemoveBlacklist: 'proxy:remove-blacklist',
  proxyAddHeaderRule: 'proxy:add-header-rule',
  proxyRemoveHeaderRule: 'proxy:remove-header-rule',

  // Analyse serveur
  analyzerServerInfo: 'analyzer:server-info',
  analyzerSecurityAudit: 'analyzer:security-audit',

  // Paramètres
  settingsGet: 'settings:get',
  settingsSet: 'settings:set'
} as const

export interface NetLensApi {
  tabs: {
    create: (url?: string) => Promise<TabState>
    close: (tabId: string) => Promise<void>
    activate: (tabId: string) => Promise<void>
    navigate: (tabId: string, url: string, opts?: { forceReload?: boolean }) => Promise<void>
    goBack: (tabId: string) => Promise<void>
    goForward: (tabId: string) => Promise<void>
    reload: (tabId: string, forceReload?: boolean) => Promise<void>
    list: () => Promise<TabState[]>
    updateBounds: (rect: LayoutRect) => Promise<void>
    getCertificate: (tabId: string) => Promise<CertificateInfo | null>
    onEvent: (cb: (tab: TabState) => void) => () => void
  }
  history: {
    list: (limit?: number) => Promise<HistoryEntry[]>
    search: (query: string) => Promise<HistoryEntry[]>
    clear: () => Promise<void>
  }
  bookmarks: {
    add: (url: string, title: string) => Promise<BookmarkEntry>
    remove: (id: number) => Promise<void>
    list: () => Promise<BookmarkEntry[]>
  }
  network: {
    list: (tabId?: string) => Promise<NetworkLogEntry[]>
    clear: () => Promise<void>
    exportHar: () => Promise<string>
    exportCsv: () => Promise<string>
    sendManual: (req: ManualRequest) => Promise<ManualResponse>
    onEntry: (cb: (entry: NetworkLogEntry) => void) => () => void
  }
  dns: {
    lookup: (hostname: string, type: string) => Promise<DnsLookupResult>
    /** Rapport complet : A, AAAA, CNAME, MX, NS, TXT, SOA, CAA (ou PTR si la cible est une IP) */
    lookupAll: (target: string) => Promise<DnsFullReport>
    cacheStats: () => Promise<DnsCacheStats>
    cacheClear: () => Promise<void>
    setServer: (server: DnsServerOption) => Promise<void>
    hostsList: () => Promise<HostsOverrideEntry[]>
    hostsSave: (entries: HostsOverrideEntry[]) => Promise<void>
  }
  route: {
    /** Reconstitue le chemin d'une URL (DNS, proxy, redirections, CDN, origine) */
    trace: (url: string) => Promise<RouteTrace>
    /** Sauts IP (traceroute système) vers une adresse déjà résolue ; annulable via requestId */
    traceIp: (ip: string, requestId: string) => Promise<IpTrace>
    cancelIp: (requestId: string) => Promise<void>
  }
  cache: {
    list: () => Promise<CacheEntryMeta[]>
    stats: () => Promise<CacheStats>
    clear: () => Promise<void>
    deleteEntry: (key: string) => Promise<void>
    /** Sonde de cache d'une URL (HTTP ou HTTPS) : MISS / HIT / EXPIRED / REVALIDATED par couche */
    probe: (url: string) => Promise<CacheProbeResult>
  }
  cookies: {
    list: () => Promise<CookieEntry[]>
    upsert: (cookie: Partial<CookieEntry> & { domain: string; name: string }) => Promise<void>
    delete: (id: number) => Promise<void>
    clearDomain: (domain: string) => Promise<void>
  }
  proxy: {
    getSettings: () => Promise<AppSettings['proxy']>
    setSettings: (settings: Partial<AppSettings['proxy']>) => Promise<AppSettings['proxy']>
    stats: () => Promise<ProxyStats>
    addBlacklist: (domain: string) => Promise<void>
    removeBlacklist: (domain: string) => Promise<void>
    addHeaderRule: (rule: Omit<HeaderRule, 'id'>) => Promise<HeaderRule>
    removeHeaderRule: (id: string) => Promise<void>
  }
  analyzer: {
    serverInfo: (tabId: string) => Promise<ServerInfo | null>
    securityAudit: (tabId: string) => Promise<SecurityAuditResult | null>
  }
  settings: {
    get: () => Promise<AppSettings>
    set: (patch: Partial<AppSettings>) => Promise<AppSettings>
  }
}
