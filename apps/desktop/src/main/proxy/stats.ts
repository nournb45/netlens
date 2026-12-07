import { getDb } from '@main/db/database'
import type { ProxyStats } from '@shared/types'

/** Compteurs globaux du proxy, persistés en SQLite (table proxy_stats,
 * partagée avec cache/store.ts qui y range ses propres compteurs sous
 * d'autres clés — pas de collision possible, les clés sont préfixées). */

let activeConnections = 0

export function connectionOpened(): void {
  activeConnections++
}
export function connectionClosed(): void {
  activeConnections = Math.max(0, activeConnections - 1)
}

function incr(key: string, by = 1): void {
  getDb()
    .prepare(
      `INSERT INTO proxy_stats (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = value + excluded.value`
    )
    .run(key, by)
}

function get(key: string): number {
  const row = getDb().prepare('SELECT value FROM proxy_stats WHERE key = ?').get(key) as
    | { value: number }
    | undefined
  return row?.value ?? 0
}

export function recordRequest(bytes: number): void {
  incr('proxy_total_requests', 1)
  incr('proxy_total_bytes', bytes)
}

export function recordBlocked(): void {
  incr('proxy_blocked_requests', 1)
}

export function getProxyStats(): ProxyStats {
  return {
    totalRequests: get('proxy_total_requests'),
    totalBytes: get('proxy_total_bytes'),
    blockedRequests: get('proxy_blocked_requests'),
    activeConnections
  }
}
