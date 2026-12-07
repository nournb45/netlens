import { describe, expect, it } from 'vitest'
import {
  buildRevalidationHeaders,
  computeAgeSeconds,
  computeCacheKey,
  computeFreshnessLifetime,
  computeFreshnessState,
  isCacheable,
  parseCacheControl
} from '@main/cache/httpCache'

describe('parseCacheControl', () => {
  it('lit max-age', () => {
    expect(parseCacheControl('max-age=120').maxAgeSeconds).toBe(120)
  })
  it('reconnaît no-store et no-cache', () => {
    const d = parseCacheControl('no-store, no-cache')
    expect(d.noStore).toBe(true)
    expect(d.noCache).toBe(true)
  })
  it('renvoie des valeurs par défaut sans en-tête', () => {
    const d = parseCacheControl(undefined)
    expect(d.maxAgeSeconds).toBeNull()
    expect(d.noStore).toBe(false)
  })
})

describe('isCacheable', () => {
  it('refuse no-store', () => {
    const r = isCacheable('GET', 200, { 'cache-control': 'no-store' })
    expect(r.cacheable).toBe(false)
  })
  it('refuse une méthode POST', () => {
    const r = isCacheable('POST', 200, {})
    expect(r.cacheable).toBe(false)
  })
  it('refuse un statut non cacheable (500)', () => {
    const r = isCacheable('GET', 500, {})
    expect(r.cacheable).toBe(false)
  })
  it('accepte un GET 200 simple', () => {
    const r = isCacheable('GET', 200, { 'cache-control': 'public, max-age=60' })
    expect(r.cacheable).toBe(true)
  })
  it('refuse une réponse avec Set-Cookie sans Cache-Control: public', () => {
    const r = isCacheable('GET', 200, { 'set-cookie': 'session=abc' })
    expect(r.cacheable).toBe(false)
  })
})

describe('computeFreshnessLifetime', () => {
  it('priorise max-age sur Expires', () => {
    const now = Date.now()
    const lifetime = computeFreshnessLifetime(
      {
        'cache-control': 'max-age=30',
        expires: new Date(now + 999_000).toUTCString()
      },
      now
    )
    expect(lifetime).toBe(30)
  })
  it('utilise Expires - Date si pas de max-age', () => {
    const now = Date.now()
    const date = new Date(now).toUTCString()
    const expires = new Date(now + 60_000).toUTCString()
    const lifetime = computeFreshnessLifetime({ date, expires }, now)
    expect(lifetime).toBeGreaterThanOrEqual(59)
    expect(lifetime).toBeLessThanOrEqual(60)
  })
  it('applique une heuristique de 10% sur Last-Modified en dernier recours', () => {
    const now = Date.now()
    const lastModified = new Date(now - 1000 * 1000).toUTCString() // il y a 1000s
    const lifetime = computeFreshnessLifetime({ 'last-modified': lastModified }, now)
    expect(lifetime).toBeGreaterThanOrEqual(90)
    expect(lifetime).toBeLessThanOrEqual(110)
  })
  it('retourne 0 sans aucun indice de fraîcheur', () => {
    expect(computeFreshnessLifetime({})).toBe(0)
  })
})

describe('computeAgeSeconds / computeFreshnessState', () => {
  it('calcule un âge correct', () => {
    const storedAt = Date.now() - 10_000
    expect(computeAgeSeconds(storedAt)).toBeGreaterThanOrEqual(9)
  })
  it('est fraîche tant que age < freshnessLifetime', () => {
    expect(computeFreshnessState(5, 10, false)).toBe('fresh')
    expect(computeFreshnessState(15, 10, false)).toBe('stale')
  })
  it('no-cache force toujours une revalidation (stale)', () => {
    expect(computeFreshnessState(0, 1000, true)).toBe('stale')
  })
})

describe('computeCacheKey', () => {
  it('ignore Vary quand absent', () => {
    expect(computeCacheKey('GET', 'http://a/x', null, {})).toBe('GET http://a/x')
  })
  it('incorpore les en-têtes listés par Vary', () => {
    const key = computeCacheKey('GET', 'http://a/x', 'Accept-Encoding', { 'accept-encoding': 'gzip' })
    expect(key).toBe('GET http://a/x|accept-encoding=gzip')
  })
})

describe('buildRevalidationHeaders', () => {
  it('ajoute If-None-Match et If-Modified-Since si fournis', () => {
    const headers = buildRevalidationHeaders('"abc"', 'Mon, 01 Jan 2024 00:00:00 GMT')
    expect(headers['if-none-match']).toBe('"abc"')
    expect(headers['if-modified-since']).toBe('Mon, 01 Jan 2024 00:00:00 GMT')
  })
  it('ne pose rien si aucun validateur', () => {
    expect(buildRevalidationHeaders(null, null)).toEqual({})
  })
})
