/**
 * Logique de fraîcheur du cache HTTP, au sens de la RFC 9111 (HTTP Caching).
 * Fonctions pures (aucun accès disque/réseau ici) : c'est ce qui les rend
 * facilement testables unitairement (voir tests/cache/httpCache.test.ts).
 *
 * Rappels de cours matérialisés par ce fichier :
 *  - Cache-Control: max-age=N  -> durée de fraîcheur explicite en secondes
 *  - Cache-Control: no-store  -> ne JAMAIS stocker la réponse
 *  - Cache-Control: no-cache  -> on peut stocker, mais il faut revalider
 *    avant chaque réutilisation (c'est un piège classique : no-cache ne veut
 *    PAS dire "ne pas mettre en cache")
 *  - Expires: date  -> durée de fraîcheur si pas de max-age
 *  - ETag / If-None-Match  -> revalidation forte (comparaison d'empreinte)
 *  - Last-Modified / If-Modified-Since -> revalidation faible (date)
 *  - Vary: en-têtes  -> la réponse dépend de la valeur de ces en-têtes de
 *    requête, donc la clé de cache doit les inclure
 */

export interface CacheControlDirectives {
  noStore: boolean
  noCache: boolean
  private: boolean
  public: boolean
  mustRevalidate: boolean
  maxAgeSeconds: number | null
}

export function parseCacheControl(headerValue: string | undefined | null): CacheControlDirectives {
  const directives: CacheControlDirectives = {
    noStore: false,
    noCache: false,
    private: false,
    public: false,
    mustRevalidate: false,
    maxAgeSeconds: null
  }
  if (!headerValue) return directives

  for (const rawPart of headerValue.split(',')) {
    const part = rawPart.trim().toLowerCase()
    if (part === 'no-store') directives.noStore = true
    else if (part === 'no-cache') directives.noCache = true
    else if (part === 'private') directives.private = true
    else if (part === 'public') directives.public = true
    else if (part === 'must-revalidate') directives.mustRevalidate = true
    else if (part.startsWith('max-age=')) {
      const value = Number.parseInt(part.slice('max-age='.length), 10)
      if (!Number.isNaN(value)) directives.maxAgeSeconds = value
    }
  }
  return directives
}

const CACHEABLE_METHODS = new Set(['GET', 'HEAD'])
const CACHEABLE_STATUS = new Set([200, 203, 204, 206, 300, 301, 404, 405, 410, 414, 501])

export interface CacheabilityDecision {
  cacheable: boolean
  reason: string
}

export function isCacheable(
  method: string,
  status: number,
  responseHeaders: Record<string, string>
): CacheabilityDecision {
  if (!CACHEABLE_METHODS.has(method.toUpperCase())) {
    return { cacheable: false, reason: `Méthode ${method} non cacheable par défaut` }
  }
  if (!CACHEABLE_STATUS.has(status)) {
    return { cacheable: false, reason: `Code de statut ${status} non cacheable` }
  }
  const cc = parseCacheControl(responseHeaders['cache-control'])
  if (cc.noStore) {
    return { cacheable: false, reason: 'Cache-Control: no-store' }
  }
  if (responseHeaders['set-cookie'] && !cc.public) {
    // Simplification pédagogique : on évite de mettre en cache une réponse
    // qui pose un cookie de session, sauf déclaration explicite "public".
    return { cacheable: false, reason: 'Réponse avec Set-Cookie (sans Cache-Control: public)' }
  }
  return { cacheable: true, reason: 'Réponse cacheable' }
}

/**
 * Calcule la durée de fraîcheur (freshness lifetime) en secondes.
 * Ordre de priorité, conforme à la RFC 9111 §4.2.1 :
 *   1. Cache-Control: max-age
 *   2. Expires - Date
 *   3. Heuristique (10% de l'âge depuis Last-Modified), plafonnée à 24h
 */
export function computeFreshnessLifetime(
  responseHeaders: Record<string, string>,
  now: number = Date.now()
): number {
  const cc = parseCacheControl(responseHeaders['cache-control'])
  if (cc.maxAgeSeconds !== null) return Math.max(0, cc.maxAgeSeconds)

  const expiresHeader = responseHeaders['expires']
  const dateHeader = responseHeaders['date']
  if (expiresHeader) {
    const expires = Date.parse(expiresHeader)
    if (!Number.isNaN(expires)) {
      const base = dateHeader && !Number.isNaN(Date.parse(dateHeader)) ? Date.parse(dateHeader) : now
      return Math.max(0, Math.round((expires - base) / 1000))
    }
  }

  const lastModifiedHeader = responseHeaders['last-modified']
  if (lastModifiedHeader) {
    const lastModified = Date.parse(lastModifiedHeader)
    if (!Number.isNaN(lastModified)) {
      const heuristic = Math.round(((now - lastModified) / 1000) * 0.1)
      return Math.min(Math.max(heuristic, 0), 24 * 3600)
    }
  }

  return 0
}

export type FreshnessState = 'fresh' | 'stale'

export function computeAgeSeconds(storedAt: number, now: number = Date.now()): number {
  return Math.max(0, Math.round((now - storedAt) / 1000))
}

export function computeFreshnessState(
  ageSeconds: number,
  freshnessLifetimeSeconds: number,
  noCacheDirective: boolean
): FreshnessState {
  if (noCacheDirective) return 'stale' // no-cache => revalidation systématique
  return ageSeconds < freshnessLifetimeSeconds ? 'fresh' : 'stale'
}

/**
 * Construit la clé de cache. Si la réponse précédente portait un en-tête
 * Vary, on inclut la valeur des en-têtes de requête concernés : deux
 * requêtes identiques en URL mais avec un Accept-Encoding différent, par
 * exemple, obtiendront alors deux entrées de cache distinctes.
 */
export function computeCacheKey(
  method: string,
  url: string,
  varyHeaderNames: string | null | undefined,
  requestHeaders: Record<string, string>
): string {
  let key = `${method.toUpperCase()} ${url}`
  if (varyHeaderNames) {
    const names = varyHeaderNames
      .split(',')
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean)
    for (const name of names) {
      key += `|${name}=${requestHeaders[name] ?? ''}`
    }
  }
  return key
}

/**
 * En-têtes de revalidation à ajouter à une requête conditionnelle, à partir
 * des métadonnées d'une entrée de cache devenue "stale".
 * If-None-Match : revalidation forte via ETag.
 * If-Modified-Since : revalidation faible via date de dernière modification.
 */
export function buildRevalidationHeaders(etag: string | null, lastModified: string | null): Record<string, string> {
  const headers: Record<string, string> = {}
  if (etag) headers['if-none-match'] = etag
  if (lastModified) headers['if-modified-since'] = lastModified
  return headers
}
