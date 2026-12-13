import type { Session } from 'electron'
import type { NetworkLogEntry } from '@shared/types'
import { insertLogEntry } from '@main/proxy/server'
import { buildRawRequestText, buildRawResponseText, detectResourceType } from '@main/proxy/httpParser'

/**
 * Observateur « côté navigateur » : voir les VRAIES réponses HTTPS sans casser le chiffrement.
 *
 * Le proxy ne voit qu'un tunnel CONNECT opaque pour le HTTPS. Mais Chromium, lui, est le client
 * TLS : il déchiffre la réponse et sait si elle vient de SON cache (fromCache) ou du réseau, et
 * avec quel code (200, 304...). L'API webRequest de la session nous expose ces informations,
 * en lecture seule (on ne modifie rien). C'est l'équivalent de l'onglet « Réseau » de Chrome.
 *
 * On ne journalise ici que ce que le proxy ne peut pas voir :
 *  - toutes les requêtes HTTPS ;
 *  - les réponses HTTP servies par le cache de Chromium (elles ne passent jamais par le proxy).
 * Le HTTP « normal » est déjà journalisé par le proxy : on évite les doublons.
 */
interface Pending {
  startedAt: number
  requestHeaders: Record<string, string>
}

export function installBrowserObserver(ses: Session): void {
  const pending = new Map<number, Pending>()

  ses.webRequest.onBeforeRequest((details, cb) => {
    pending.set(details.id, { startedAt: details.timestamp, requestHeaders: {} })
    cb({})
  })
  ses.webRequest.onSendHeaders((details) => {
    const p = pending.get(details.id)
    if (p) p.requestHeaders = Object.fromEntries(Object.entries(details.requestHeaders).map(([k, v]) => [k.toLowerCase(), String(v)]))
  })

  const finish = (
    details: Electron.OnCompletedListenerDetails | Electron.OnErrorOccurredListenerDetails,
    error: string | null
  ): void => {
    const p = pending.get(details.id)
    pending.delete(details.id)
    let url: URL
    try {
      url = new URL(details.url)
    } catch {
      return
    }
    const fromCache = details.fromCache
    const isHttps = url.protocol === 'https:'
    if (!isHttps && !(url.protocol === 'http:' && fromCache)) return

    let status = 'statusCode' in details ? details.statusCode : 0
    const rawHeaders = 'responseHeaders' in details ? (details.responseHeaders ?? {}) : {}
    const responseHeaders: Record<string, string> = {}
    for (const [k, v] of Object.entries(rawHeaders)) responseHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v)

    // Chromium signale « fromCache » AUSSI quand il a revalidé une copie périmée auprès du serveur
    // (le 304 est absorbé en interne). Si la réponse n'avait aucune durée de fraîcheur
    // (max-age=0 / no-cache), la copie n'a pas pu être rejouée sans demander au serveur :
    // c'était donc une revalidation, qu'on présente comme 304 Not Modified (déduction).
    const cc = (responseHeaders['cache-control'] ?? '').toLowerCase()
    const mustRevalidate = /max-age=0|no-cache/.test(cc)
    const revalidated = !error && fromCache && mustRevalidate
    if (revalidated) status = 304
    const source: NetworkLogEntry['source'] = error
      ? 'error'
      : revalidated || status === 304
        ? 'revalidated'
        : fromCache
          ? 'cache'
          : 'network'
    const total = p ? Math.max(0, Math.round(details.timestamp - p.startedAt)) : 0
    const size = Number(responseHeaders['content-length'] ?? 0) || 0

    insertLogEntry({
      tabId: null,
      method: details.method,
      url: details.url,
      host: url.hostname,
      protocol: isHttps ? 'https' : 'http',
      status: status || null,
      resourceType: detectResourceType(responseHeaders['content-type'], details.url),
      sizeBytes: fromCache ? 0 : size,
      timing: { dns: -1, connect: -1, tls: -1, ttfb: -1, download: -1, total: fromCache ? 0 : total },
      source,
      requestHeaders: p?.requestHeaders ?? {},
      responseHeaders,
      rawRequest: buildRawRequestText(details.method, details.url, p?.requestHeaders ?? {}),
      rawResponse: error ? error : buildRawResponseText(status, revalidated ? 'Not Modified (revalidé par le navigateur)' : fromCache ? 'OK (cache du navigateur)' : '', responseHeaders),
      bodyPreview: null,
      bodyPath: null,
      startedAt: new Date(Date.now() - total).toISOString(),
      blockedReason: null
    })
  }

  ses.webRequest.onCompleted((d) => finish(d, null))
  ses.webRequest.onErrorOccurred((d) => finish(d, d.error))
}
