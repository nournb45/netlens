import http from 'node:http'
import https from 'node:https'
import zlib from 'node:zlib'
import type { TLSSocket } from 'node:tls'
import type { ManualRequest, ManualResponse, TlsInfo } from '@shared/types'
import { cachedResolveIpv4 } from '@main/dns/cache'
import { loadSettings } from '@main/settings'
import { validateHttpUrl, validateResolvedAddress } from './targetGuard'

/**
 * Options internes (jamais exposées au renderer) : elles servent au tracé de
 * route, qui réutilise ce client pour chaque saut de redirection.
 */
export interface ManualClientOptions {
  /** Arrête la lecture après N octets (les en-têtes suffisent pour un tracé). */
  maxBodyBytes?: number
  /** Adresse IP déjà résolue : évite une 2e résolution DNS (et de fausser les statistiques du cache DNS). */
  resolvedIp?: string
  /** Refuse les schémas non http(s) et les cibles internes (voir targetGuard.ts). */
  enforceGuard?: boolean
}

/**
 * Client HTTP manuel (façon Postman/curl) : permet de composer une requête
 * à la main (méthode, en-têtes, corps) et d'observer la réponse brute.
 *
 * Deux chemins possibles :
 *  - viaProxy (par défaut, HTTP en clair) : la requête est envoyée AU PROXY
 *    NetLens en « forme absolue » (GET http://hôte/chemin), exactement comme le
 *    fait un navigateur configuré avec un proxy. Elle apparaît donc dans le
 *    panneau Réseau et peut être servie par le cache.
 *  - direct : on contacte le serveur nous-mêmes. C'est le seul choix pour le
 *    HTTPS : un proxy ne pourrait que relayer un tunnel CONNECT chiffré, et
 *    NetLens ne verrait plus la réponse. Ici NetLens EST le client TLS, donc il
 *    peut lire les en-têtes et le certificat.
 */
export function sendManualRequest(request: ManualRequest, opts: ManualClientOptions = {}): Promise<ManualResponse> {
  return new Promise((resolve) => {
    void run(request, opts, resolve)
  })
}

const fail = (start: number, error: string, extra: Partial<ManualResponse> = {}): ManualResponse => ({
  status: 0,
  statusText: '',
  headers: {},
  body: '',
  durationMs: Date.now() - start,
  error,
  ...extra
})

/** Les en-têtes répétés (Set-Cookie) arrivent en tableau : on les joint par saut de ligne pour l'affichage. */
function normalizeHeaders(raw: http.IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined) continue
    out[name] = Array.isArray(value) ? value.join('\n') : value
  }
  return out
}

/** Décompresse le corps si le serveur l'a compressé (Content-Encoding), pour l'afficher lisiblement. */
function decodeBody(buf: Buffer, encoding: string | undefined): string {
  try {
    const enc = (encoding ?? '').toLowerCase()
    if (enc.includes('gzip')) return zlib.gunzipSync(buf).toString('utf-8')
    if (enc.includes('br')) return zlib.brotliDecompressSync(buf).toString('utf-8')
    if (enc.includes('deflate')) return zlib.inflateSync(buf).toString('utf-8')
  } catch {
    return `[corps compressé (${encoding}) illisible ou tronqué]`
  }
  return buf.toString('utf-8')
}

function readTls(socket: unknown): TlsInfo | undefined {
  const s = socket as TLSSocket
  if (typeof s?.getPeerCertificate !== 'function' || !s.encrypted) return undefined
  const cert = s.getPeerCertificate()
  // Un champ du certificat peut être une chaîne ou un tableau : on prend la 1re valeur.
  const first = (v: string | string[] | undefined): string | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))
  const name = (o: { CN?: string | string[]; O?: string | string[] } | undefined): string | null =>
    o ? (first(o.CN) ?? first(o.O)) : null
  return {
    protocol: s.getProtocol?.() ?? null,
    cipher: s.getCipher?.()?.name ?? null,
    subject: name(cert?.subject),
    issuer: name(cert?.issuer),
    validFrom: cert?.valid_from ?? null,
    validTo: cert?.valid_to ?? null,
    authorized: s.authorized
  }
}

async function run(request: ManualRequest, opts: ManualClientOptions, resolve: (r: ManualResponse) => void): Promise<void> {
  const start = Date.now()

  let target: URL
  if (opts.enforceGuard) {
    const check = validateHttpUrl(request.url)
    if (!check.ok) return resolve(fail(start, check.reason))
    target = check.url
  } else {
    try {
      target = new URL(request.url)
    } catch {
      return resolve(fail(start, 'URL invalide'))
    }
  }

  // Résolution par NOTRE module DNS (cache TTL + split DNS pour *.lab), pas
  // par le résolveur du système : sinon "shop.lab" serait introuvable ici
  // alors que le proxy, lui, sait le résoudre.
  let ip = opts.resolvedIp
  if (!ip) {
    const dns = await cachedResolveIpv4(target.hostname)
    ip = dns.records[0]?.value
  }
  if (!ip) return resolve(fail(start, `Résolution DNS impossible pour ${target.hostname}`))

  if (opts.enforceGuard) {
    const check = validateResolvedAddress(target.hostname, ip)
    if (!check.ok) return resolve(fail(start, check.reason))
  }

  // Choix du chemin : proxy NetLens (HTTP en clair seulement) ou direct.
  const isHttps = target.protocol === 'https:'
  const proxy = loadSettings().proxy
  const wantsProxy = request.viaProxy !== false
  const useProxy = wantsProxy && !isHttps && proxy.mode !== 'direct'
  let proxyNote: string | undefined
  if (wantsProxy && isHttps) {
    proxyNote =
      'HTTPS : un proxy ne pourrait relayer qu\'un tunnel chiffré (CONNECT) ; la requête part donc en direct pour que NetLens puisse lire les en-têtes.'
  } else if (wantsProxy && !isHttps && proxy.mode === 'direct') {
    proxyNote = 'Le mode du proxy est « Direct » : la requête n\'est pas passée par le proxy NetLens.'
  }

  const transport = isHttps ? https : http
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : request.body
  const headers: Record<string, string | number> = {
    host: target.host,
    ...request.headers,
    ...(body ? { 'content-length': Buffer.byteLength(body) } : {})
  }

  const requestOptions: http.RequestOptions = useProxy
    ? {
        // Forme absolue : le chemin est l'URL complète, l'hôte TCP est le proxy.
        method: request.method,
        hostname: '127.0.0.1',
        port: proxy.port,
        path: target.toString(),
        headers,
        timeout: 15000
      }
    : {
        method: request.method,
        hostname: target.hostname,
        port: target.port || (isHttps ? 443 : 80),
        path: target.pathname + target.search,
        headers,
        timeout: 15000,
        // On impose l'IP déjà résolue ; l'en-tête Host (et le SNI en HTTPS) restent le nom de domaine.
        lookup: ((_h: string, o: { all?: boolean }, cb: CallableFunction) => {
          if (o?.all) cb(null, [{ address: ip, family: 4 }])
          else cb(null, ip, 4)
        }) as unknown as http.RequestOptions['lookup']
      }

  const req = (useProxy ? http : transport).request(requestOptions, (res) => {
    const chunks: Buffer[] = []
    let received = 0
    let finished = false

    const finish = (): void => {
      if (finished) return
      finished = true
      const responseHeaders = normalizeHeaders(res.headers)
      resolve({
        status: res.statusCode ?? 0,
        statusText: res.statusMessage ?? '',
        headers: responseHeaders,
        body: decodeBody(Buffer.concat(chunks), responseHeaders['content-encoding']),
        durationMs: Date.now() - start,
        remoteAddress: useProxy ? undefined : (res.socket?.remoteAddress ?? ip),
        tls: useProxy ? undefined : readTls(res.socket),
        viaProxy: useProxy,
        proxyNote
      })
    }

    res.on('data', (c: Buffer) => {
      chunks.push(c)
      received += c.length
      // Limite atteinte : on rend la main et on coupe la connexion (inutile de tout lire).
      if (opts.maxBodyBytes !== undefined && received >= opts.maxBodyBytes) {
        finish()
        res.destroy()
      }
    })
    res.on('end', finish)
    res.on('error', finish)
    res.on('close', finish)
  })

  req.on('timeout', () => {
    req.destroy(new Error('Délai dépassé (15s)'))
  })
  req.on('error', (err) => {
    resolve(fail(start, err.message, { proxyNote }))
  })

  if (body) req.write(body)
  req.end()
}
