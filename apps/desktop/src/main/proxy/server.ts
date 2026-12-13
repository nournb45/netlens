import { EventEmitter } from 'node:events'
import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import net from 'node:net'
import zlib from 'node:zlib'
import { getDb } from '@main/db/database'
import { cachedResolveIpv4 } from '@main/dns/cache'
import { storeSetCookie } from '@main/cookies/cookieJar'
import * as httpCache from '@main/cache/httpCache'
import * as cacheStore from '@main/cache/store'
import { applyHeaderRules, isBlacklisted } from './rules'
import * as stats from './stats'
import { BandwidthThrottle, delay } from './throttle'
import { buildRawRequestText, buildRawResponseText, detectResourceType } from './httpParser'
import type { NetworkLogEntry, ProxyMode, TimingBreakdown } from '@shared/types'

/**
 * Proxy HTTP/HTTPS local de NetLens — écrit entièrement à la main avec les
 * modules natifs Node.js (http, net, zlib), sans bibliothèque de proxy
 * toute faite, conformément à la consigne pédagogique du projet.
 *
 * Deux chemins bien distincts, comme pour tout proxy HTTP :
 *  - Trafic HTTP en clair : le client envoie une requête avec une URL
 *    absolue ("GET http://exemple.com/ HTTP/1.1"). On peut donc lire et
 *    modifier entièrement la requête et la réponse : c'est ce chemin qui
 *    alimente l'inspecteur détaillé (en-têtes, corps, cache, cookies...).
 *  - Trafic HTTPS : le client envoie "CONNECT exemple.com:443". On ouvre un
 *    tunnel TCP brut vers la cible et on relaie les octets sans les
 *    déchiffrer (pas de "Man-in-the-middle" : plus simple, plus sûr, et
 *    suffisant pour illustrer le principe du tunnel CONNECT).
 */

export interface ProxyRuntimeSettings {
  mode: ProxyMode
  upstreamUrl: string | null
  simulatedLatencyMs: number
  simulatedBandwidthKbps: number | null
  blockThirdPartyCookies: boolean
}

let runtimeSettings: ProxyRuntimeSettings = {
  mode: 'netlens',
  upstreamUrl: null,
  simulatedLatencyMs: 0,
  simulatedBandwidthKbps: null,
  blockThirdPartyCookies: false
}

export function setRuntimeSettings(patch: Partial<ProxyRuntimeSettings>): void {
  runtimeSettings = { ...runtimeSettings, ...patch }
}
export function getRuntimeSettings(): ProxyRuntimeSettings {
  return runtimeSettings
}

// Hôte "principal" de l'onglet actif, maintenu par le gestionnaire d'onglets
// (voir main/browser/tabManager.ts). Utilisé uniquement pour classer un
// cookie en first-party / third-party — simplification documentée dans
// docs/RAPPORT.md : on ne propage pas un identifiant d'onglet jusqu'au
// proxy pour chaque requête, on se base sur l'onglet actif au moment T.
let activeTopHost: string | null = null
export function setActiveTopHost(host: string | null): void {
  activeTopHost = host
}

export const proxyEvents = new EventEmitter()

const MAX_BUFFER_BYTES = 20 * 1024 * 1024 // 20 Mo : au-delà, pas de mise en cache/aperçu

function emptyTiming(): TimingBreakdown {
  return { dns: -1, connect: -1, tls: -1, ttfb: -1, download: -1, total: 0 }
}

export function insertLogEntry(entry: Omit<NetworkLogEntry, 'id'>): void {
  const db = getDb()
  const result = db
    .prepare(
      `INSERT INTO network_log
        (tab_id, method, url, host, protocol, status, resource_type, size_bytes, timing_json,
         source, request_headers_json, response_headers_json, raw_request, raw_response,
         body_preview, body_path, started_at, blocked_reason)
       VALUES (@tabId, @method, @url, @host, @protocol, @status, @resourceType, @sizeBytes, @timingJson,
         @source, @requestHeadersJson, @responseHeadersJson, @rawRequest, @rawResponse,
         @bodyPreview, @bodyPath, @startedAt, @blockedReason)`
    )
    .run({
      tabId: entry.tabId,
      method: entry.method,
      url: entry.url,
      host: entry.host,
      protocol: entry.protocol,
      status: entry.status,
      resourceType: entry.resourceType,
      sizeBytes: entry.sizeBytes,
      timingJson: JSON.stringify(entry.timing),
      source: entry.source,
      requestHeadersJson: JSON.stringify(entry.requestHeaders),
      responseHeadersJson: JSON.stringify(entry.responseHeaders),
      rawRequest: entry.rawRequest,
      rawResponse: entry.rawResponse,
      bodyPreview: entry.bodyPreview,
      bodyPath: entry.bodyPath,
      startedAt: entry.startedAt,
      blockedReason: entry.blockedReason
    })

  const full: NetworkLogEntry = { ...entry, id: Number(result.lastInsertRowid) }
  proxyEvents.emit('entry', full)
}

function decodeBodyPreview(body: Buffer, headers: Record<string, string>): string | null {
  if (body.byteLength === 0) return ''
  try {
    const encoding = (headers['content-encoding'] ?? '').toLowerCase()
    let decoded = body
    if (encoding.includes('gzip')) decoded = zlib.gunzipSync(body)
    else if (encoding.includes('br')) decoded = zlib.brotliDecompressSync(body)
    else if (encoding.includes('deflate')) decoded = zlib.inflateSync(body)

    const contentType = (headers['content-type'] ?? '').toLowerCase()
    const isText =
      contentType.includes('text') ||
      contentType.includes('json') ||
      contentType.includes('javascript') ||
      contentType.includes('xml') ||
      contentType.includes('html') ||
      contentType === ''
    if (!isText) return '[binaire]'
    const text = decoded.toString('utf-8')
    return text.length > 5000 ? text.slice(0, 5000) + '\n…(tronqué)' : text
  } catch {
    return '[impossible de décoder le corps]'
  }
}

function registrableHostMatches(a: string, b: string): boolean {
  const partsA = a.split('.').slice(-2).join('.')
  const partsB = b.split('.').slice(-2).join('.')
  return partsA === partsB
}

/**
 * Traite une requête HTTP en clair (URL absolue). Gère le filtrage, la
 * résolution DNS, le cache RFC 9111, les règles d'en-têtes, la simulation
 * de latence/bande passante, puis journalise le résultat pour l'inspecteur.
 */
async function handlePlainHttpRequest(
  clientReq: IncomingMessage,
  clientRes: ServerResponse
): Promise<void> {
  const startedAt = Date.now()
  let targetUrl: URL
  try {
    targetUrl = new URL(clientReq.url ?? '')
  } catch {
    clientRes.writeHead(400, { 'Content-Type': 'text/plain' })
    clientRes.end('NetLens Proxy: URL absolue requise (requête mal formée)')
    return
  }

  const method = clientReq.method ?? 'GET'
  const host = targetUrl.hostname

  // --- 1. Filtrage (liste noire de domaines) --------------------------------
  if (isBlacklisted(host)) {
    stats.recordBlocked()
    const page = buildBlockPage(host)
    clientRes.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' })
    clientRes.end(page)
    insertLogEntry({
      tabId: null,
      method,
      url: targetUrl.toString(),
      host,
      protocol: 'http',
      status: 403,
      resourceType: 'document',
      sizeBytes: Buffer.byteLength(page),
      timing: emptyTiming(),
      source: 'blocked',
      requestHeaders: clientReq.headers as Record<string, string>,
      responseHeaders: {},
      rawRequest: buildRawRequestText(method, clientReq.url ?? '', clientReq.headers as Record<string, string>),
      rawResponse: '',
      bodyPreview: null,
      bodyPath: null,
      startedAt: new Date(startedAt).toISOString(),
      blockedReason: `Domaine ${host} présent dans la liste noire NetLens`
    })
    return
  }

  const requestHeaders = applyHeaderRules(clientReq.headers as Record<string, string>, 'request')
  const cacheKey = httpCache.computeCacheKey(method, targetUrl.toString(), null, requestHeaders)
  const isCacheableMethod = method === 'GET' || method === 'HEAD'

  // --- 2. Cache HTTP : tentative de lecture ----------------------------------
  if (isCacheableMethod) {
    const noCacheRequested = /no-cache/i.test(requestHeaders['cache-control'] ?? '') ||
      /no-cache/i.test(requestHeaders['pragma'] ?? '')
    const cached = noCacheRequested ? null : cacheStore.lookupEntry(cacheKey)

    if (cached && cached.isFresh) {
      cacheStore.markBadge(cacheKey, 'HIT')
      cacheStore.recordHit(cached.body.byteLength)
      await relayCachedResponse(clientRes, cached, 'HIT')
      logFromCache(startedAt, method, targetUrl, host, requestHeaders, cached, 'cache')
      return
    }

    if (cached && !cached.isFresh) {
      // --- 3. Revalidation conditionnelle (ETag / Last-Modified) ------------
      const revalidationHeaders = httpCache.buildRevalidationHeaders(cached.row.etag, cached.row.last_modified)
      const upstream = await forwardToOrigin(method, targetUrl, { ...requestHeaders, ...revalidationHeaders }, clientReq)
      if (upstream.status === 304) {
        cacheStore.touchRevalidated(cacheKey, upstream.headers)
        cacheStore.recordRevalidated(cached.body.byteLength)
        await relayCachedResponse(clientRes, cached, 'REVALIDATED', upstream.headers)
        logFromCache(startedAt, method, targetUrl, host, requestHeaders, cached, 'revalidated', upstream.timing)
        return
      }
      await finishFreshResponse(upstream, clientRes, clientReq, targetUrl, method, host, requestHeaders, startedAt, cacheKey)
      return
    }
  }

  // --- 4. Aucune entrée de cache utilisable : requête normale ---------------
  const upstream = await forwardToOrigin(method, targetUrl, requestHeaders, clientReq)
  await finishFreshResponse(upstream, clientRes, clientReq, targetUrl, method, host, requestHeaders, startedAt, isCacheableMethod ? cacheKey : null)
}

interface UpstreamResult {
  status: number
  statusText: string
  headers: Record<string, string>
  body: Buffer
  timing: TimingBreakdown
  truncated: boolean
}

/** Envoie la requête au serveur d'origine (ou à un proxy amont si configuré)
 * et attend la réponse complète (voir note sur la mise en mémoire tampon
 * dans docs/RAPPORT.md : simplification volontaire pour un outil pédagogique). */
async function forwardToOrigin(
  method: string,
  targetUrl: URL,
  headers: Record<string, string>,
  clientReq: IncomingMessage
): Promise<UpstreamResult> {
  const t0 = Date.now()
  const dnsResult = await cachedResolveIpv4(targetUrl.hostname)
  const tDns = Date.now()

  const useUpstream = runtimeSettings.mode === 'upstream' && runtimeSettings.upstreamUrl
  const upstreamUrl = useUpstream ? new URL(runtimeSettings.upstreamUrl as string) : null

  const forwardHeaders: Record<string, string> = { ...headers, host: targetUrl.host }
  delete (forwardHeaders as Record<string, string>)['proxy-connection']

  const options: http.RequestOptions = useUpstream
    ? {
        host: upstreamUrl!.hostname,
        port: upstreamUrl!.port ? Number(upstreamUrl!.port) : 80,
        method,
        path: targetUrl.toString(),
        headers: forwardHeaders
      }
    : {
        host: targetUrl.hostname,
        port: targetUrl.port ? Number(targetUrl.port) : 80,
        method,
        path: targetUrl.pathname + targetUrl.search,
        headers: forwardHeaders,
        // On force la connexion vers l'IP déjà résolue par notre cache DNS,
        // pour éviter une seconde résolution redondante côté Node.
        //
        // Attention (piège Node ≥ 18) : depuis l'arrivée de l'option
        // `autoSelectFamily`, net.connect appelle cette fonction avec
        // `{ all: true }` et attend alors un TABLEAU d'adresses. Si on lui
        // renvoie une simple chaîne dans ce cas, Node lit `adresses[0].address`
        // sur une chaîne et échoue avec « Invalid IP address: undefined ».
        lookup: ((hostname: string, opts: { all?: boolean }, cb: CallableFunction) => {
          const address = dnsResult.records[0]?.value
          if (!address) {
            cb(new Error(`DNS : aucune adresse IPv4 pour ${hostname}`))
            return
          }
          if (opts?.all) cb(null, [{ address, family: 4 }])
          else cb(null, address, 4)
        }) as unknown as http.RequestOptions['lookup']
      }

  // Latence simulée : appliquée avant d'ouvrir la connexion vers l'origine,
  // pour retarder l'ensemble de l'échange (cf. panneau Proxy > Simulation réseau).
  if (runtimeSettings.simulatedLatencyMs > 0) await delay(runtimeSettings.simulatedLatencyMs)

  return new Promise((resolve) => {
    let tConnect = tDns
    const req = http.request(options, (res) => {
      let tFirstByte = 0
      const chunks: Buffer[] = []
      let size = 0
      let truncated = false

      res.on('data', (chunk: Buffer) => {
        if (tFirstByte === 0) tFirstByte = Date.now()
        size += chunk.byteLength
        if (size <= MAX_BUFFER_BYTES) chunks.push(chunk)
        else truncated = true
      })
      res.on('end', () => {
        const tEnd = Date.now()
        resolve({
          status: res.statusCode ?? 0,
          statusText: res.statusMessage ?? '',
          headers: res.headers as Record<string, string>,
          body: Buffer.concat(chunks),
          truncated,
          timing: {
            dns: dnsResult.fromCache ? 0 : tDns - t0,
            connect: Math.max(0, tConnect - tDns),
            tls: 0,
            ttfb: Math.max(0, (tFirstByte || tEnd) - tConnect),
            download: Math.max(0, tEnd - (tFirstByte || tConnect)),
            total: tEnd - t0
          }
        })
      })
    })

    req.on('socket', (socket) => {
      socket.once('connect', () => {
        tConnect = Date.now()
      })
    })

    req.on('error', (err) => {
      resolve({
        status: 0,
        statusText: err.message,
        headers: {},
        body: Buffer.from(''),
        truncated: false,
        timing: { ...emptyTiming(), total: Date.now() - t0 }
      })
    })

    if (method !== 'GET' && method !== 'HEAD') {
      clientReq.pipe(req)
    } else {
      req.end()
    }
  })
}

async function finishFreshResponse(
  upstream: UpstreamResult,
  clientRes: ServerResponse,
  clientReq: IncomingMessage,
  targetUrl: URL,
  method: string,
  host: string,
  requestHeaders: Record<string, string>,
  startedAt: number,
  cacheKeyIfCacheable: string | null
): Promise<void> {
  const responseHeaders = applyHeaderRules(upstream.headers, 'response')

  // Cookies : on capture Set-Cookie pour le gestionnaire pédagogique, sans
  // jamais bloquer leur transmission au navigateur (sauf réglage explicite).
  const setCookieRaw = (upstream.headers['set-cookie'] as unknown as string[] | undefined) ?? []
  const topHost = activeTopHost
  const isThirdPartyResponse = topHost ? !registrableHostMatches(host, topHost) : false
  let finalSetCookie = setCookieRaw
  if (isThirdPartyResponse && runtimeSettings.blockThirdPartyCookies) {
    finalSetCookie = []
  } else {
    for (const sc of setCookieRaw) storeSetCookie(host, sc, targetUrl.toString(), topHost)
  }

  if (upstream.status > 0) {
    const headersToSend: http.OutgoingHttpHeaders = { ...responseHeaders }
    if (finalSetCookie.length > 0) headersToSend['set-cookie'] = finalSetCookie
    else delete headersToSend['set-cookie']
    clientRes.writeHead(upstream.status, upstream.statusText, headersToSend)

    if (runtimeSettings.simulatedBandwidthKbps) {
      const throttle = new BandwidthThrottle(runtimeSettings.simulatedBandwidthKbps)
      throttle.pipe(clientRes)
      throttle.end(upstream.body)
    } else {
      clientRes.end(upstream.body)
    }
  } else {
    clientRes.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
    clientRes.end(`NetLens Proxy : impossible de contacter ${host} (${upstream.statusText})`)
  }

  const decision = httpCache.isCacheable(method, upstream.status, responseHeaders)
  if (cacheKeyIfCacheable && decision.cacheable && !upstream.truncated) {
    cacheStore.putEntry({
      key: cacheKeyIfCacheable,
      url: targetUrl.toString(),
      method,
      status: upstream.status,
      responseHeaders,
      body: upstream.body
    })
    cacheStore.recordMiss()
  } else if (cacheKeyIfCacheable) {
    cacheStore.recordMiss()
  }

  stats.recordRequest(upstream.body.byteLength)

  insertLogEntry({
    tabId: null,
    method,
    url: targetUrl.toString(),
    host,
    protocol: 'http',
    status: upstream.status || null,
    resourceType: detectResourceType(responseHeaders['content-type'], targetUrl.toString()),
    sizeBytes: upstream.body.byteLength,
    timing: upstream.timing,
    source: upstream.status > 0 ? 'network' : 'error',
    requestHeaders,
    responseHeaders,
    rawRequest: buildRawRequestText(method, clientReq.url ?? '', requestHeaders),
    rawResponse: buildRawResponseText(upstream.status, upstream.statusText, responseHeaders),
    bodyPreview: decodeBodyPreview(upstream.body, responseHeaders),
    bodyPath: null,
    startedAt: new Date(startedAt).toISOString(),
    blockedReason: null
  })
}

async function relayCachedResponse(
  clientRes: ServerResponse,
  cached: cacheStore.LookupResult,
  _badge: 'HIT' | 'REVALIDATED',
  overrideHeaders?: Record<string, string>
): Promise<void> {
  if (runtimeSettings.simulatedLatencyMs > 0) await delay(runtimeSettings.simulatedLatencyMs)
  const headers = JSON.parse(cached.row.response_headers_json) as Record<string, string>
  const merged = { ...headers, ...(overrideHeaders ?? {}) }
  delete (merged as Record<string, string>)['set-cookie']
  clientRes.writeHead(cached.row.status, merged)
  clientRes.end(cached.body)
}

function logFromCache(
  startedAt: number,
  method: string,
  targetUrl: URL,
  host: string,
  requestHeaders: Record<string, string>,
  cached: cacheStore.LookupResult,
  source: 'cache' | 'revalidated',
  revalidationTiming?: TimingBreakdown
): void {
  const headers = JSON.parse(cached.row.response_headers_json) as Record<string, string>
  stats.recordRequest(cached.body.byteLength)
  insertLogEntry({
    tabId: null,
    method,
    url: targetUrl.toString(),
    host,
    protocol: 'http',
    status: source === 'revalidated' ? 304 : cached.row.status,
    resourceType: detectResourceType(headers['content-type'], targetUrl.toString()),
    sizeBytes: cached.body.byteLength,
    timing: revalidationTiming ?? { ...emptyTiming(), total: Date.now() - startedAt },
    source,
    requestHeaders,
    responseHeaders: headers,
    rawRequest: buildRawRequestText(method, targetUrl.toString(), requestHeaders),
    rawResponse: buildRawResponseText(cached.row.status, source === 'revalidated' ? 'Not Modified' : 'OK (cache)', headers),
    bodyPreview: decodeBodyPreview(cached.body, headers),
    bodyPath: null,
    startedAt: new Date(startedAt).toISOString(),
    blockedReason: null
  })
}

function buildBlockPage(host: string): string {
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Bloqué par NetLens</title>
<style>
  body{font-family:Inter,system-ui,sans-serif;background:#0B0E14;color:#E5E7EB;
    display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
  .card{background:#131722;border:1px solid #262C3D;border-radius:12px;padding:32px 40px;max-width:480px;text-align:center}
  h1{color:#EF4444;font-size:20px} code{background:#1A1F2E;padding:2px 6px;border-radius:6px;color:#22D3EE}
</style></head>
<body><div class="card">
  <h1>🚫 Domaine bloqué</h1>
  <p>Le proxy NetLens a bloqué une requête vers <code>${host}</code> car ce domaine figure dans la liste noire configurée dans le panneau Proxy.</p>
</div></body></html>`
}

/** Tunnel CONNECT (HTTPS) : relais TCP brut, sans déchiffrement. */
function handleConnectTunnel(req: IncomingMessage, clientSocket: net.Socket, head: Buffer): void {
  const [host, portStr] = (req.url ?? '').split(':')
  const port = Number(portStr) || 443
  const startedAt = Date.now()

  // Un socket sans écouteur 'error' fait planter tout le processus principal (exception non
  // interceptée). Cas réel : le navigateur ferme un onglet ou change de page pendant qu'un tunnel
  // relaie encore des octets → « write EPIPE » / ECONNRESET. On les absorbe : la connexion est
  // simplement terminée ; le nettoyage se fait dans les gestionnaires 'close' plus bas.
  let serverSideSocket: net.Socket | null = null
  clientSocket.on('error', () => {
    clientSocket.destroy()
    serverSideSocket?.destroy()
  })

  if (isBlacklisted(host)) {
    stats.recordBlocked()
    clientSocket.write('HTTP/1.1 403 Forbidden\r\n\r\n')
    clientSocket.end()
    insertLogEntry({
      tabId: null,
      method: 'CONNECT',
      url: `https://${host}:${port}`,
      host,
      protocol: 'https',
      status: 403,
      resourceType: 'other',
      sizeBytes: 0,
      timing: emptyTiming(),
      source: 'blocked',
      requestHeaders: {},
      responseHeaders: {},
      rawRequest: `CONNECT ${host}:${port} HTTP/1.1`,
      rawResponse: '',
      bodyPreview: null,
      bodyPath: null,
      startedAt: new Date(startedAt).toISOString(),
      blockedReason: `Domaine ${host} présent dans la liste noire NetLens`
    })
    return
  }

  stats.connectionOpened()
  // connectionClosed() ne doit compter qu'UNE fois, quel que soit le chemin (erreur, fermeture, 502).
  let counted = false
  const closeOnce = (): void => {
    if (counted) return
    counted = true
    stats.connectionClosed()
  }

  void (async () => {
    const t0 = Date.now()
    const dnsResult = await cachedResolveIpv4(host)
    const tDns = Date.now()
    const targetIp = dnsResult.records[0]?.value

    if (!targetIp) {
      if (!clientSocket.destroyed) clientSocket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n')
      clientSocket.end()
      closeOnce()
      return
    }

    if (runtimeSettings.simulatedLatencyMs > 0) await delay(runtimeSettings.simulatedLatencyMs)

    if (clientSocket.destroyed) {
      closeOnce()
      return
    }

    const serverSocket = net.connect(port, targetIp, () => {
      const tConnect = Date.now()
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head && head.length) serverSocket.write(head)

      let bytes = 0
      const onData = (chunk: Buffer): void => {
        bytes += chunk.byteLength
      }

      if (runtimeSettings.simulatedBandwidthKbps) {
        const upThrottle = new BandwidthThrottle(runtimeSettings.simulatedBandwidthKbps)
        const downThrottle = new BandwidthThrottle(runtimeSettings.simulatedBandwidthKbps)
        clientSocket.pipe(upThrottle).pipe(serverSocket)
        serverSocket.pipe(downThrottle).pipe(clientSocket)
      } else {
        clientSocket.pipe(serverSocket)
        serverSocket.pipe(clientSocket)
      }
      clientSocket.on('data', onData)
      serverSocket.on('data', onData)

      const finalize = (): void => {
        stats.recordRequest(bytes)
        closeOnce()
        insertLogEntry({
          tabId: null,
          method: 'CONNECT',
          url: `https://${host}:${port}`,
          host,
          protocol: 'https',
          status: 200,
          resourceType: 'other',
          sizeBytes: bytes,
          timing: {
            dns: dnsResult.fromCache ? 0 : tDns - t0,
            connect: tConnect - tDns,
            tls: -1,
            ttfb: -1,
            download: -1,
            total: Date.now() - t0
          },
          source: 'network',
          requestHeaders: {},
          responseHeaders: {},
          rawRequest: `CONNECT ${host}:${port} HTTP/1.1`,
          rawResponse: '(tunnel chiffré — contenu non inspectable sans déchiffrement TLS)',
          bodyPreview: null,
          bodyPath: null,
          startedAt: new Date(startedAt).toISOString(),
          blockedReason: null
        })
      }
      // Chaque extrémité qui se ferme ferme l'autre (sinon un tunnel mort resterait ouvert).
      clientSocket.on('close', () => {
        serverSocket.destroy()
        finalize()
      })
      serverSocket.on('close', () => clientSocket.destroy())
    })
    serverSideSocket = serverSocket

    serverSocket.on('error', () => {
      // Avant l'établissement du tunnel on peut encore répondre 502 ; après, on coupe simplement.
      if (!clientSocket.destroyed && clientSocket.writable && !serverSocket.connecting && serverSocket.bytesWritten === 0) {
        clientSocket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n')
      }
      clientSocket.destroy()
      closeOnce()
    })
  })()
}

let server: http.Server | null = null

export function startProxyServer(port: number): http.Server {
  if (server) return server
  server = http.createServer((req, res) => {
    void handlePlainHttpRequest(req, res)
  })
  server.on('connect', (req, clientSocket, head) => {
    handleConnectTunnel(req, clientSocket as net.Socket, head as Buffer)
  })
  // On écoute UNIQUEMENT sur la boucle locale (127.0.0.1), jamais sur
  // 0.0.0.0/:: : sans cette précision, Node écouterait sur toutes les
  // interfaces réseau et n'importe quelle machine du réseau local pourrait
  // configurer NetLens comme proxy et naviguer à travers ce poste
  // (« open proxy »). Le proxy n'a besoin d'être joignable que par
  // l'application elle-même, donc la boucle locale suffit.
  server.listen(port, '127.0.0.1')
  return server
}

export function stopProxyServer(): void {
  server?.close()
  server = null
}
