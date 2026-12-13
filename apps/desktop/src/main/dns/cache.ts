import type { DnsCacheEntry, DnsCacheStats, DnsLookupResult, DnsRecordType } from '@shared/types'
import { resolveHostsOverride } from './hosts'
import { describeServerFor, lookupViaSystem, queryRecordType } from './resolver'

/**
 * Cache DNS applicatif avec TTL — c'est la pièce pédagogique centrale du
 * module DNS : le module natif node:dns ne met RIEN en cache lui-même
 * (chaque appel part sur le réseau), donc ce cache est entièrement écrit
 * par nous. Clé = "hostname|TYPE". On retient, pour chaque entrée :
 *  - les enregistrements obtenus,
 *  - l'instant de mise en cache et le TTL minimum des enregistrements,
 *  - le nombre de hits (requêtes servies depuis ce cache) et de misses
 *    (requêtes ayant nécessité une vraie résolution réseau).
 */

interface InternalEntry {
  records: DnsCacheEntry['records']
  cachedAt: number
  ttlSeconds: number
}

const store = new Map<string, InternalEntry>()
let hitCount = 0
let missCount = 0

const DEFAULT_TTL_SECONDS = 60 // appliqué si le serveur ne renvoie pas de TTL exploitable

function cacheKey(hostname: string, type: DnsRecordType): string {
  return `${hostname.toLowerCase()}|${type}`
}

function isExpired(entry: InternalEntry): boolean {
  return Date.now() > entry.cachedAt + entry.ttlSeconds * 1000
}

/**
 * Résout un hostname pour un type d'enregistrement donné, en consultant le
 * cache TTL avant d'interroger le réseau. C'est cette fonction que le proxy
 * et l'outil "DNS Lookup" manuel appellent tous les deux.
 */
export async function lookupWithCache(
  hostname: string,
  type: DnsRecordType
): Promise<DnsLookupResult> {
  const start = performance.now()

  // 1. Le fichier "hosts" local a toujours priorité, comme sur un vrai OS.
  if (type === 'A') {
    const override = resolveHostsOverride(hostname)
    if (override) {
      return {
        hostname,
        server: 'hosts (local)',
        resolutionMs: Math.round((performance.now() - start) * 100) / 100,
        fromCache: true,
        records: [{ type: 'A', value: override }]
      }
    }
  }

  const key = cacheKey(hostname, type)
  const cached = store.get(key)
  if (cached && !isExpired(cached)) {
    hitCount++
    return {
      hostname,
      server: describeServerFor(hostname),
      resolutionMs: Math.round((performance.now() - start) * 100) / 100,
      fromCache: true,
      records: cached.records
    }
  }

  missCount++
  try {
    let records = await queryRecordType(hostname, type)
    let server = describeServerFor(hostname)

    // 2. Repli sur le résolveur du SYSTÈME si la requête DNS pure n'a rien
    // donné pour une adresse IPv4. Indispensable : des noms comme
    // « localhost » (ou toute entrée du fichier hosts de Windows/Linux)
    // n'existent dans aucun serveur DNS — seul dns.lookup() les trouve.
    // Voir le commentaire détaillé de lookupViaSystem() dans resolver.ts.
    if (records.length === 0 && type === 'A') {
      const systemAddress = await lookupViaSystem(hostname)
      if (systemAddress) {
        records = [{ type: 'A', value: systemAddress }]
        server = 'résolveur système (hosts)'
      }
    }

    const ttlSeconds =
      records.length > 0 && records.every((r) => typeof r.ttl === 'number')
        ? Math.min(...records.map((r) => r.ttl as number))
        : DEFAULT_TTL_SECONDS
    store.set(key, { records, cachedAt: Date.now(), ttlSeconds: Math.max(ttlSeconds, 1) })
    return {
      hostname,
      server,
      resolutionMs: Math.round((performance.now() - start) * 100) / 100,
      fromCache: false,
      records,
      error: records.length === 0 ? 'Aucun enregistrement trouvé (NXDOMAIN ou timeout)' : undefined
    }
  } catch (err) {
    return {
      hostname,
      server: describeServerFor(hostname),
      resolutionMs: Math.round((performance.now() - start) * 100) / 100,
      fromCache: false,
      records: [],
      error: err instanceof Error ? err.message : String(err)
    }
  }
}

/** Résolution rapide IPv4 utilisée par le proxy, via le cache TTL. */
export async function cachedResolveIpv4(hostname: string): Promise<DnsLookupResult> {
  return lookupWithCache(hostname, 'A')
}

export function getDnsCacheStats(): DnsCacheStats {
  const entries: DnsCacheEntry[] = []
  for (const [key, entry] of store.entries()) {
    if (isExpired(entry)) continue
    const [hostname, type] = key.split('|') as [string, DnsRecordType]
    const expiresAt = entry.cachedAt + entry.ttlSeconds * 1000
    entries.push({
      hostname,
      type,
      records: entry.records,
      cachedAt: entry.cachedAt,
      expiresAt,
      remainingTtlSeconds: Math.max(0, Math.round((expiresAt - Date.now()) / 1000))
    })
  }
  entries.sort((a, b) => b.cachedAt - a.cachedAt)
  return { hits: hitCount, misses: missCount, entries }
}

export function clearDnsCache(): void {
  store.clear()
  hitCount = 0
  missCount = 0
}
