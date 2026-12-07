import { app } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getDb } from '@main/db/database'
import type { CacheBadge, CacheEntryMeta, CacheStats } from '@shared/types'
import { computeAgeSeconds, computeFreshnessLifetime, parseCacheControl } from './httpCache'

/**
 * Stockage physique du cache HTTP : le corps de chaque réponse est écrit
 * dans un fichier sous userData/cache/<hash>.bin (évite de charger des Mo
 * de données en mémoire ou dans SQLite), tandis que les métadonnées
 * (en-têtes, fraîcheur, badge HIT/MISS...) vivent dans la table
 * cache_entries pour permettre des requêtes rapides depuis l'UI.
 */

let cacheDir: string | null = null
function getCacheDir(): string {
  if (!cacheDir) {
    cacheDir = join(app.getPath('userData'), 'cache')
    if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true })
  }
  return cacheDir
}

function bodyPathFor(key: string): string {
  const hash = createHash('sha256').update(key).digest('hex')
  return join(getCacheDir(), `${hash}.bin`)
}

let maxSizeBytes = 100 * 1024 * 1024 // 100 Mo par défaut, modifiable via les paramètres

export function setMaxCacheSizeBytes(bytes: number): void {
  maxSizeBytes = bytes
}

export interface PutEntryInput {
  key: string
  url: string
  method: string
  status: number
  responseHeaders: Record<string, string>
  body: Buffer
}

export function putEntry(input: PutEntryInput): void {
  const db = getDb()
  const path = bodyPathFor(input.key)
  writeFileSync(path, input.body)

  const cc = input.responseHeaders['cache-control'] ?? null
  db.prepare(
    `INSERT INTO cache_entries
      (key, url, method, status, size_bytes, stored_at, freshness_lifetime_seconds,
       etag, last_modified, cache_control, vary, response_headers_json, body_path,
       last_badge, hit_count, last_accessed_at)
     VALUES (@key, @url, @method, @status, @size, @storedAt, @freshness,
       @etag, @lastModified, @cacheControl, @vary, @headersJson, @bodyPath,
       'MISS', 0, @storedAt)
     ON CONFLICT(key) DO UPDATE SET
       url=excluded.url, method=excluded.method, status=excluded.status,
       size_bytes=excluded.size_bytes, stored_at=excluded.stored_at,
       freshness_lifetime_seconds=excluded.freshness_lifetime_seconds,
       etag=excluded.etag, last_modified=excluded.last_modified,
       cache_control=excluded.cache_control, vary=excluded.vary,
       response_headers_json=excluded.response_headers_json, body_path=excluded.body_path,
       last_badge='MISS', last_accessed_at=excluded.last_accessed_at`
  ).run({
    key: input.key,
    url: input.url,
    method: input.method,
    status: input.status,
    size: input.body.byteLength,
    storedAt: new Date().toISOString(),
    freshness: computeFreshnessLifetime(input.responseHeaders),
    etag: input.responseHeaders['etag'] ?? null,
    lastModified: input.responseHeaders['last-modified'] ?? null,
    cacheControl: cc,
    vary: input.responseHeaders['vary'] ?? null,
    headersJson: JSON.stringify(input.responseHeaders),
    bodyPath: path
  })

  enforceLru()
}

interface StoredRow {
  key: string
  url: string
  method: string
  status: number
  size_bytes: number
  stored_at: string
  freshness_lifetime_seconds: number
  etag: string | null
  last_modified: string | null
  cache_control: string | null
  vary: string | null
  response_headers_json: string
  body_path: string
  last_badge: CacheBadge
  hit_count: number
  last_accessed_at: string
}

export interface LookupResult {
  row: StoredRow
  ageSeconds: number
  isFresh: boolean
  body: Buffer
}

export function lookupEntry(key: string): LookupResult | null {
  const db = getDb()
  const row = db.prepare('SELECT * FROM cache_entries WHERE key = ?').get(key) as
    | StoredRow
    | undefined
  if (!row) return null
  if (!existsSync(row.body_path)) return null

  const ageSeconds = computeAgeSeconds(new Date(row.stored_at).getTime())
  const cc = parseCacheControl(row.cache_control)
  const isFresh = !cc.noCache && ageSeconds < row.freshness_lifetime_seconds
  return { row, ageSeconds, isFresh, body: readFileSync(row.body_path) }
}

export function markBadge(key: string, badge: CacheBadge): void {
  const db = getDb()
  const touchHit = badge === 'HIT' || badge === 'REVALIDATED'
  db.prepare(
    `UPDATE cache_entries SET last_badge = ?, last_accessed_at = ?${
      touchHit ? ', hit_count = hit_count + 1' : ''
    } WHERE key = ?`
  ).run(badge, new Date().toISOString(), key)
}

/** Rafraîchit stored_at/en-têtes après une revalidation 304 réussie. */
export function touchRevalidated(key: string, responseHeaders: Record<string, string>): void {
  const db = getDb()
  db.prepare(
    `UPDATE cache_entries SET stored_at = ?, freshness_lifetime_seconds = ?,
       etag = COALESCE(?, etag), last_modified = COALESCE(?, last_modified),
       cache_control = COALESCE(?, cache_control), last_badge = 'REVALIDATED',
       hit_count = hit_count + 1, last_accessed_at = ? WHERE key = ?`
  ).run(
    new Date().toISOString(),
    computeFreshnessLifetime(responseHeaders),
    responseHeaders['etag'] ?? null,
    responseHeaders['last-modified'] ?? null,
    responseHeaders['cache-control'] ?? null,
    new Date().toISOString(),
    key
  )
}

export function deleteEntry(key: string): void {
  const db = getDb()
  const row = db.prepare('SELECT body_path FROM cache_entries WHERE key = ?').get(key) as
    | { body_path: string }
    | undefined
  if (row && existsSync(row.body_path)) rmSync(row.body_path, { force: true })
  db.prepare('DELETE FROM cache_entries WHERE key = ?').run(key)
}

export function clearAll(): void {
  const db = getDb()
  const rows = db.prepare('SELECT body_path FROM cache_entries').all() as { body_path: string }[]
  for (const r of rows) {
    if (existsSync(r.body_path)) rmSync(r.body_path, { force: true })
  }
  db.prepare('DELETE FROM cache_entries').run()
  db.prepare("DELETE FROM proxy_stats WHERE key IN ('cache_hits','cache_misses','cache_revalidated','bytes_saved')").run()
}

/** Éviction LRU : tant que la taille totale dépasse la limite, on supprime
 * l'entrée dont last_accessed_at est le plus ancien. */
function enforceLru(): void {
  const db = getDb()
  let total = (
    db.prepare('SELECT COALESCE(SUM(size_bytes),0) as total FROM cache_entries').get() as {
      total: number
    }
  ).total

  while (total > maxSizeBytes) {
    const oldest = db
      .prepare('SELECT key, size_bytes FROM cache_entries ORDER BY last_accessed_at ASC LIMIT 1')
      .get() as { key: string; size_bytes: number } | undefined
    if (!oldest) break
    deleteEntry(oldest.key)
    total -= oldest.size_bytes
  }
}

function incrStat(key: string, by = 1): void {
  const db = getDb()
  db.prepare(
    `INSERT INTO proxy_stats (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = value + excluded.value`
  ).run(key, by)
}
export function recordHit(bytesSaved: number): void {
  incrStat('cache_hits', 1)
  incrStat('bytes_saved', bytesSaved)
}
export function recordMiss(): void {
  incrStat('cache_misses', 1)
}
export function recordRevalidated(bytesSaved: number): void {
  incrStat('cache_revalidated', 1)
  incrStat('bytes_saved', bytesSaved)
}

function getStat(key: string): number {
  const db = getDb()
  const row = db.prepare('SELECT value FROM proxy_stats WHERE key = ?').get(key) as
    | { value: number }
    | undefined
  return row?.value ?? 0
}

export function listMeta(): CacheEntryMeta[] {
  const db = getDb()
  const rows = db.prepare('SELECT * FROM cache_entries ORDER BY last_accessed_at DESC').all() as StoredRow[]
  const now = Date.now()
  return rows.map((row) => {
    const ageSeconds = computeAgeSeconds(new Date(row.stored_at).getTime(), now)
    return {
      key: row.key,
      url: row.url,
      method: row.method,
      status: row.status,
      sizeBytes: row.size_bytes,
      storedAt: row.stored_at,
      freshnessLifetimeSeconds: row.freshness_lifetime_seconds,
      ageSeconds,
      remainingFreshSeconds: Math.max(0, row.freshness_lifetime_seconds - ageSeconds),
      etag: row.etag,
      lastModified: row.last_modified,
      cacheControl: row.cache_control,
      vary: row.vary,
      lastBadge: row.last_badge,
      hitCount: row.hit_count
    }
  })
}

export function getStats(): CacheStats {
  const db = getDb()
  const agg = db
    .prepare('SELECT COUNT(*) as n, COALESCE(SUM(size_bytes),0) as total FROM cache_entries')
    .get() as { n: number; total: number }
  return {
    totalEntries: agg.n,
    totalSizeBytes: agg.total,
    maxSizeBytes,
    hitCount: getStat('cache_hits'),
    missCount: getStat('cache_misses'),
    revalidatedCount: getStat('cache_revalidated'),
    bytesSaved: getStat('bytes_saved')
  }
}
