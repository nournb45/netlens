/**
 * Types partagés entre le processus principal (main), le pont (preload)
 * et l'interface (renderer). C'est le "contrat" de l'API IPC exposée par
 * window.api — toute modification ici doit rester synchronisée dans les
 * trois mondes pour garder le typage strict de bout en bout.
 */

// ---------------------------------------------------------------------------
// Onglets et navigation
// ---------------------------------------------------------------------------

export interface TabState {
  id: string
  title: string
  url: string
  isLoading: boolean
  canGoBack: boolean
  canGoForward: boolean
  /** true si la page est servie en HTTPS avec un certificat valide */
  isSecure: boolean
  favicon: string | null
  /** Résumé du serveur détecté sur la ressource principale (Apache/Nginx/...) */
  serverSoftware: string | null
}

export interface CertificateInfo {
  issuer: string
  subject: string
  validFrom: string
  validTo: string
  algorithm: string
  fingerprint: string
}

export interface LayoutRect {
  x: number
  y: number
  width: number
  height: number
}

// ---------------------------------------------------------------------------
// Historique et favoris (SQLite)
// ---------------------------------------------------------------------------

export interface HistoryEntry {
  id: number
  url: string
  title: string
  visitedAt: string
}

export interface BookmarkEntry {
  id: number
  url: string
  title: string
  createdAt: string
}

// ---------------------------------------------------------------------------
// Inspecteur réseau (ce que capture le proxy)
// ---------------------------------------------------------------------------

export type RequestSource = 'network' | 'cache' | 'revalidated' | 'blocked' | 'error'

export type ResourceType =
  | 'document'
  | 'stylesheet'
  | 'script'
  | 'image'
  | 'font'
  | 'xhr'
  | 'json'
  | 'other'

export interface TimingBreakdown {
  /** Résolution DNS (ms) — -1 si servi depuis le cache DNS (quasi instantané) */
  dns: number
  /** Établissement de la connexion TCP (ms) */
  connect: number
  /** Négociation TLS (ms) — 0 pour le trafic HTTP en clair */
  tls: number
  /** Time To First Byte : entre l'envoi de la requête et le 1er octet de réponse */
  ttfb: number
  /** Téléchargement du corps de la réponse (ms) */
  download: number
  /** Durée totale (ms) */
  total: number
}

export interface NetworkLogEntry {
  id: number
  tabId: string | null
  method: string
  url: string
  host: string
  protocol: 'http' | 'https'
  status: number | null
  resourceType: ResourceType
  sizeBytes: number
  timing: TimingBreakdown
  source: RequestSource
  requestHeaders: Record<string, string>
  responseHeaders: Record<string, string>
  /** Texte brut de la requête, tel qu'il circule sur le réseau (HTTP/1.1) */
  rawRequest: string
  /** Texte brut de la réponse (vide pour le tunnel CONNECT non déchiffré) */
  rawResponse: string
  bodyPreview: string | null
  bodyPath: string | null
  startedAt: string
  blockedReason: string | null
}

// ---------------------------------------------------------------------------
// Client HTTP manuel (type Postman)
// ---------------------------------------------------------------------------

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'

export interface ManualRequest {
  method: HttpMethod
  url: string
  headers: Record<string, string>
  body: string
}

export interface ManualResponse {
  status: number
  statusText: string
  headers: Record<string, string>
  body: string
  durationMs: number
  error?: string
}

// ---------------------------------------------------------------------------
// DNS
// ---------------------------------------------------------------------------

export type DnsRecordType = 'A' | 'AAAA' | 'CNAME' | 'MX' | 'NS' | 'TXT'

export interface DnsRecord {
  type: DnsRecordType
  value: string
  priority?: number
  ttl?: number
}

export interface DnsLookupResult {
  hostname: string
  server: string
  resolutionMs: number
  fromCache: boolean
  records: DnsRecord[]
  error?: string
}

export interface DnsCacheEntry {
  hostname: string
  type: DnsRecordType
  records: DnsRecord[]
  cachedAt: number
  expiresAt: number
  remainingTtlSeconds: number
}

export interface DnsCacheStats {
  hits: number
  misses: number
  entries: DnsCacheEntry[]
}

export type DnsServerOption = 'system' | 'google' | 'cloudflare' | 'lab'

export interface HostsOverrideEntry {
  hostname: string
  ip: string
  enabled: boolean
}

// ---------------------------------------------------------------------------
// Cache HTTP (RFC 9111)
// ---------------------------------------------------------------------------

export type CacheBadge = 'HIT' | 'MISS' | 'REVALIDATED' | 'STALE' | 'BYPASS'

export interface CacheEntryMeta {
  key: string
  url: string
  method: string
  status: number
  sizeBytes: number
  storedAt: string
  freshnessLifetimeSeconds: number
  ageSeconds: number
  remainingFreshSeconds: number
  etag: string | null
  lastModified: string | null
  cacheControl: string | null
  vary: string | null
  lastBadge: CacheBadge
  hitCount: number
}

export interface CacheStats {
  totalEntries: number
  totalSizeBytes: number
  maxSizeBytes: number
  hitCount: number
  missCount: number
  revalidatedCount: number
  bytesSaved: number
}

// ---------------------------------------------------------------------------
// Cookies
// ---------------------------------------------------------------------------

export type SameSitePolicy = 'Strict' | 'Lax' | 'None' | 'unspecified'

export interface CookieEntry {
  id: number
  domain: string
  path: string
  name: string
  value: string
  expiresAt: string | null
  httpOnly: boolean
  secure: boolean
  sameSite: SameSitePolicy
  isThirdParty: boolean
  createdAt: string
  lastSeenUrl: string | null
}

// ---------------------------------------------------------------------------
// Proxy
// ---------------------------------------------------------------------------

export type ProxyMode = 'direct' | 'netlens' | 'upstream'

export interface ProxySettings {
  mode: ProxyMode
  port: number
  upstreamUrl: string | null
  blacklist: string[]
  headerRules: HeaderRule[]
  simulatedLatencyMs: number
  simulatedBandwidthKbps: number | null
  blockThirdPartyCookies: boolean
}

export interface HeaderRule {
  id: string
  action: 'set' | 'remove'
  target: 'request' | 'response'
  headerName: string
  headerValue: string
  enabled: boolean
}

export interface ProxyStats {
  totalRequests: number
  totalBytes: number
  blockedRequests: number
  activeConnections: number
}

// ---------------------------------------------------------------------------
// Analyse serveur / audit sécurité
// ---------------------------------------------------------------------------

export interface ServerInfo {
  software: string | null
  version: string | null
  httpVersion: string
  compression: string | null
  keepAlive: boolean
  via: string | null
  xCache: string | null
}

export type SecurityGrade = 'A' | 'B' | 'C' | 'D' | 'F'

export interface SecurityHeaderCheck {
  header: string
  present: boolean
  value: string | null
  ok: boolean
  explanation: string
}

export interface SecurityAuditResult {
  grade: SecurityGrade
  score: number
  checks: SecurityHeaderCheck[]
  apacheSnippet: string
  nginxSnippet: string
}

// ---------------------------------------------------------------------------
// Paramètres applicatifs
// ---------------------------------------------------------------------------

export type ThemeMode = 'dark' | 'light'
export type InspectorDock = 'bottom' | 'right' | 'hidden'

export interface AppSettings {
  theme: ThemeMode
  inspectorDock: InspectorDock
  sidebarCollapsed: boolean
  homepage: string
  dnsServer: DnsServerOption
  proxy: ProxySettings
  cacheMaxSizeBytes: number
}
