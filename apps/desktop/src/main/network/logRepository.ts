import { getDb } from '@main/db/database'
import type { NetworkLogEntry } from '@shared/types'

interface LogRow {
  id: number
  tab_id: string | null
  method: string
  url: string
  host: string
  protocol: string
  status: number | null
  resource_type: string
  size_bytes: number
  timing_json: string
  source: string
  request_headers_json: string
  response_headers_json: string
  raw_request: string
  raw_response: string
  body_preview: string | null
  body_path: string | null
  started_at: string
  blocked_reason: string | null
}

function rowToEntry(row: LogRow): NetworkLogEntry {
  return {
    id: row.id,
    tabId: row.tab_id,
    method: row.method,
    url: row.url,
    host: row.host,
    protocol: row.protocol as NetworkLogEntry['protocol'],
    status: row.status,
    resourceType: row.resource_type as NetworkLogEntry['resourceType'],
    sizeBytes: row.size_bytes,
    timing: JSON.parse(row.timing_json),
    source: row.source as NetworkLogEntry['source'],
    requestHeaders: JSON.parse(row.request_headers_json),
    responseHeaders: JSON.parse(row.response_headers_json),
    rawRequest: row.raw_request,
    rawResponse: row.raw_response,
    bodyPreview: row.body_preview,
    bodyPath: row.body_path,
    startedAt: row.started_at,
    blockedReason: row.blocked_reason
  }
}

/** Retourne les 500 dernières entrées (les plus récentes en premier),
 * éventuellement filtrées par onglet. Limite volontaire pour garder
 * l'inspecteur réactif même après une longue session de navigation. */
export function listNetworkLog(tabId?: string): NetworkLogEntry[] {
  const db = getDb()
  const rows = tabId
    ? (db
        .prepare('SELECT * FROM network_log WHERE tab_id = ? ORDER BY id DESC LIMIT 500')
        .all(tabId) as LogRow[])
    : (db.prepare('SELECT * FROM network_log ORDER BY id DESC LIMIT 500').all() as LogRow[])
  return rows.map(rowToEntry).reverse()
}
