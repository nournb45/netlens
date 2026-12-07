import { getDb } from '@main/db/database'
import type { CookieEntry } from '@shared/types'
import { buildCookieHeader, domainMatches, parseSetCookie, pathMatches } from './parser'

/**
 * Pot à cookies (cookie jar) de NetLens, séparé du gestionnaire natif de
 * Chromium : celui-ci alimente l'inspecteur pédagogique à partir du trafic
 * vu par NOTRE proxy (donc essentiellement les requêtes HTTP en clair,
 * typiquement le lab Docker — le HTTPS tunnelé via CONNECT n'est pas
 * déchiffré, donc invisible pour ce pot à cookies, voir proxy/server.ts).
 */

interface CookieRow {
  id: number
  domain: string
  path: string
  name: string
  value: string
  expires_at: string | null
  http_only: number
  secure: number
  same_site: string
  is_third_party: number
  created_at: string
  last_seen_url: string | null
}

function rowToEntry(row: CookieRow): CookieEntry {
  return {
    id: row.id,
    domain: row.domain,
    path: row.path,
    name: row.name,
    value: row.value,
    expiresAt: row.expires_at,
    httpOnly: row.http_only === 1,
    secure: row.secure === 1,
    sameSite: row.same_site as CookieEntry['sameSite'],
    isThirdParty: row.is_third_party === 1,
    createdAt: row.created_at,
    lastSeenUrl: row.last_seen_url
  }
}

export function listCookies(): CookieEntry[] {
  const db = getDb()
  const rows = db.prepare('SELECT * FROM cookies ORDER BY domain, name').all() as CookieRow[]
  return rows.map(rowToEntry)
}

/**
 * Enregistre un cookie reçu via Set-Cookie. `topLevelHost` est le domaine
 * de la page principale affichée dans l'onglet au moment de la requête :
 * il permet de classer le cookie en first-party (même domaine que la page)
 * ou third-party (domaine différent, typiquement un traceur publicitaire).
 */
export function storeSetCookie(
  responseHost: string,
  headerValue: string,
  requestUrl: string,
  topLevelHost: string | null
): void {
  const parsed = parseSetCookie(headerValue)
  if (!parsed) return

  const domain = parsed.domain || responseHost
  const isThirdParty = topLevelHost ? !domainMatches(domain, topLevelHost) && !domainMatches(topLevelHost, domain) : false

  const db = getDb()
  db.prepare(
    `INSERT INTO cookies (domain, path, name, value, expires_at, http_only, secure, same_site, is_third_party, last_seen_url)
     VALUES (@domain, @path, @name, @value, @expiresAt, @httpOnly, @secure, @sameSite, @thirdParty, @lastSeenUrl)
     ON CONFLICT(domain, path, name) DO UPDATE SET
       value=excluded.value, expires_at=excluded.expires_at, http_only=excluded.http_only,
       secure=excluded.secure, same_site=excluded.same_site, is_third_party=excluded.is_third_party,
       last_seen_url=excluded.last_seen_url`
  ).run({
    domain,
    path: parsed.path,
    name: parsed.name,
    value: parsed.value,
    expiresAt: parsed.expiresAt,
    httpOnly: parsed.httpOnly ? 1 : 0,
    secure: parsed.secure ? 1 : 0,
    sameSite: parsed.sameSite,
    thirdParty: isThirdParty ? 1 : 0,
    lastSeenUrl: requestUrl
  })
}

/** Construit l'en-tête Cookie à joindre à une requête sortante. */
export function getCookieHeaderFor(requestHost: string, requestPath: string, isSecure: boolean): string | null {
  const db = getDb()
  const rows = db.prepare('SELECT * FROM cookies').all() as CookieRow[]
  const now = Date.now()

  const matching = rows.filter((row) => {
    if (row.expires_at && new Date(row.expires_at).getTime() < now) return false
    if (row.secure === 1 && !isSecure) return false
    if (!domainMatches(row.domain, requestHost)) return false
    if (!pathMatches(row.path, requestPath)) return false
    return true
  })

  if (matching.length === 0) return null
  return buildCookieHeader(matching)
}

export function upsertCookie(cookie: Partial<CookieEntry> & { domain: string; name: string }): void {
  const db = getDb()
  db.prepare(
    `INSERT INTO cookies (domain, path, name, value, expires_at, http_only, secure, same_site, is_third_party, last_seen_url)
     VALUES (@domain, @path, @name, @value, @expiresAt, @httpOnly, @secure, @sameSite, @thirdParty, @lastSeenUrl)
     ON CONFLICT(domain, path, name) DO UPDATE SET
       value=excluded.value, expires_at=excluded.expires_at, http_only=excluded.http_only,
       secure=excluded.secure, same_site=excluded.same_site`
  ).run({
    domain: cookie.domain,
    path: cookie.path ?? '/',
    name: cookie.name,
    value: cookie.value ?? '',
    expiresAt: cookie.expiresAt ?? null,
    httpOnly: cookie.httpOnly ? 1 : 0,
    secure: cookie.secure ? 1 : 0,
    sameSite: cookie.sameSite ?? 'unspecified',
    thirdParty: cookie.isThirdParty ? 1 : 0,
    lastSeenUrl: cookie.lastSeenUrl ?? null
  })
}

export function deleteCookie(id: number): void {
  getDb().prepare('DELETE FROM cookies WHERE id = ?').run(id)
}

export function clearCookiesForDomain(domain: string): void {
  getDb().prepare('DELETE FROM cookies WHERE domain = ?').run(domain)
}
