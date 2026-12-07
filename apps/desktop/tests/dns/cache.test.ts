import { beforeEach, describe, expect, it, vi } from 'vitest'

// On isole le cache DNS de tout accès réseau réel en simulant le résolveur
// bas niveau : ce test vérifie uniquement LA LOGIQUE DE CACHE (TTL, hits,
// misses) écrite à la main dans dns/cache.ts, pas node:dns lui-même.
vi.mock('@main/dns/resolver', () => ({
  queryRecordType: vi.fn(async (_hostname: string, _type: string) => [
    { type: 'A', value: '203.0.113.10', ttl: 1 }
  ]),
  describeCurrentServer: () => 'test-server',
  lookupViaSystem: vi.fn(async () => null)
}))
vi.mock('@main/dns/hosts', () => ({
  resolveHostsOverride: () => null
}))

describe('cache DNS TTL', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('un premier appel est un miss, le second (avant expiration du TTL) est un hit', async () => {
    const { lookupWithCache, getDnsCacheStats, clearDnsCache } = await import('@main/dns/cache')
    clearDnsCache()

    const first = await lookupWithCache('exemple.lab', 'A')
    expect(first.fromCache).toBe(false)

    const second = await lookupWithCache('exemple.lab', 'A')
    expect(second.fromCache).toBe(true)
    expect(second.records).toEqual(first.records)

    const stats = getDnsCacheStats()
    expect(stats.hits).toBe(1)
    expect(stats.misses).toBe(1)
  })

  it('une entrée expire après son TTL et redevient un miss', async () => {
    const { lookupWithCache, clearDnsCache } = await import('@main/dns/cache')
    clearDnsCache()

    await lookupWithCache('expire.lab', 'A') // miss, TTL = 1s simulé
    await new Promise((r) => setTimeout(r, 1100))
    const afterExpiry = await lookupWithCache('expire.lab', 'A')
    expect(afterExpiry.fromCache).toBe(false)
  })

  it('vider le cache réinitialise les compteurs et les entrées', async () => {
    const { lookupWithCache, getDnsCacheStats, clearDnsCache } = await import('@main/dns/cache')
    await lookupWithCache('clear.lab', 'A')
    clearDnsCache()
    const stats = getDnsCacheStats()
    expect(stats.hits).toBe(0)
    expect(stats.misses).toBe(0)
    expect(stats.entries).toHaveLength(0)
  })
})
