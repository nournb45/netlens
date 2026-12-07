import { app } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getDb } from '@main/db/database'
import type { NetworkLogEntry } from '@shared/types'
import { listNetworkLog } from './logRepository'

/**
 * Export des journaux réseau aux formats HAR (HTTP Archive — standard
 * ouvert, lisible par Chrome DevTools/Firefox) et CSV (pour une analyse
 * rapide dans un tableur). Écriture directe sur disque dans le dossier
 * Documents de l'utilisateur, nom de fichier horodaté.
 */

function harEntryFromLog(entry: NetworkLogEntry): object {
  return {
    startedDateTime: entry.startedAt,
    time: entry.timing.total,
    request: {
      method: entry.method,
      url: entry.url,
      httpVersion: 'HTTP/1.1',
      headers: Object.entries(entry.requestHeaders).map(([name, value]) => ({ name, value })),
      queryString: [],
      headersSize: -1,
      bodySize: -1
    },
    response: {
      status: entry.status ?? 0,
      statusText: '',
      httpVersion: 'HTTP/1.1',
      headers: Object.entries(entry.responseHeaders).map(([name, value]) => ({ name, value })),
      content: {
        size: entry.sizeBytes,
        mimeType: entry.responseHeaders['content-type'] ?? 'application/octet-stream',
        text: entry.bodyPreview ?? ''
      },
      headersSize: -1,
      bodySize: entry.sizeBytes
    },
    cache: {},
    timings: {
      dns: entry.timing.dns,
      connect: entry.timing.connect,
      ssl: entry.timing.tls,
      send: 0,
      wait: entry.timing.ttfb,
      receive: entry.timing.download
    }
  }
}

export function exportHar(): string {
  const entries = listNetworkLog()
  const har = {
    log: {
      version: '1.2',
      creator: { name: 'NetLens', version: '0.1.0' },
      entries: entries.map(harEntryFromLog)
    }
  }
  const path = join(app.getPath('documents'), `netlens-export-${Date.now()}.har`)
  writeFileSync(path, JSON.stringify(har, null, 2), 'utf-8')
  return path
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

export function exportCsv(): string {
  const entries = listNetworkLog()
  const header = ['Méthode', 'URL', 'Statut', 'Type', 'Taille (o)', 'Durée (ms)', 'Source', 'Date']
  const lines = [header.join(',')]
  for (const e of entries) {
    lines.push(
      [
        e.method,
        csvEscape(e.url),
        String(e.status ?? ''),
        e.resourceType,
        String(e.sizeBytes),
        String(e.timing.total),
        e.source,
        e.startedAt
      ].join(',')
    )
  }
  const path = join(app.getPath('documents'), `netlens-export-${Date.now()}.csv`)
  writeFileSync(path, lines.join('\n'), 'utf-8')
  return path
}

export function clearNetworkLog(): void {
  getDb().prepare('DELETE FROM network_log').run()
}
