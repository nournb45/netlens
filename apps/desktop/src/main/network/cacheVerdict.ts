import type { CacheLayerObservation, CacheVerdict } from '@shared/types'

/**
 * Lecture du « verdict de cache » dans les en-têtes d'une réponse (fonction PURE).
 *
 * Pourquoi : un cache situé DERRIÈRE le client (reverse proxy Nginx, CDN, Redis
 * côté application) ne parle pas dans le protocole HTTP ; il ne laisse de trace
 * que si l'administrateur ajoute un en-tête (ex. `add_header X-Cache-Status
 * $upstream_cache_status;`). Le client ne peut donc que LIRE ces indices.
 */

const VERDICTS: CacheVerdict[] = ['HIT', 'MISS', 'EXPIRED', 'REVALIDATED', 'STALE', 'BYPASS', 'DYNAMIC']

/** Extrait un verdict d'une valeur d'en-tête : « HIT », « Miss from cloudfront », « HIT, MISS »... */
export function parseVerdict(value: string): CacheVerdict | null {
  const v = value.toUpperCase()
  // « HIT, MISS » (plusieurs caches en cascade, ex. Fastly) : un des nœuds a dû aller chercher
  // la réponse plus loin, donc la requête n'a pas été servie entièrement depuis le cache : MISS.
  if (/\bHIT\b/.test(v) && /\bMISS\b/.test(v)) return 'MISS'
  for (const candidate of VERDICTS) if (new RegExp(`\\b${candidate}\\b`).test(v)) return candidate
  if (/\bUPDATING\b/.test(v)) return 'STALE'
  return null
}

/** Paramètres de fraîcheur d'un Cache-Control (secondes) ; null si absent. */
export function parseCacheControl(value: string | undefined): { maxAge: number | null; directives: string[] } {
  if (!value) return { maxAge: null, directives: [] }
  const directives = value.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean)
  const ma = directives.find((d) => d.startsWith('s-maxage=')) ?? directives.find((d) => d.startsWith('max-age='))
  const n = ma ? Number(ma.split('=')[1]) : NaN
  return { maxAge: Number.isFinite(n) ? n : null, directives }
}

const NGINX_HEADERS = ['x-cache-status', 'x-proxy-cache', 'x-nginx-cache', 'x-fastcgi-cache']
const CDN_HEADERS = ['cf-cache-status', 'x-cache', 'x-served-by', 'x-vercel-cache', 'x-amz-cf-pop', 'x-cdn-cache']
/** En-têtes qu'une application peut poser pour dire « ma donnée vient de Redis ». */
const APP_HEADER_RE = /^x-(redis|app|api|data|db)-?(cache|source)?$|^x-cache-(redis|app|source|layer)$|^x-redis/

export function classifyResponse(
  headers: Record<string, string>,
  status: number,
  conditional: boolean
): CacheLayerObservation[] {
  const h: Record<string, string> = {}
  for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = v
  const out: CacheLayerObservation[] = []

  // 1. Reverse proxy Nginx : verdict explicite exposé par l'admin.
  for (const name of NGINX_HEADERS) {
    if (h[name] === undefined) continue
    const verdict = parseVerdict(h[name])
    if (verdict) out.push({ layer: 'nginx', verdict, evidence: `${name}: ${h[name]}` })
    break
  }
  // Render (et d'autres hébergeurs) indiquent le logiciel de l'ORIGINE derrière le CDN dans un en-tête dédié.
  if (!out.some((o) => o.layer === 'nginx') && /nginx/i.test(h['x-render-origin-server'] ?? '')) {
    out.push({ layer: 'nginx', verdict: null, evidence: `x-render-origin-server: ${h['x-render-origin-server']} — origine Nginx, mais il n'expose pas son état de cache` })
  }
  // Nginx sans en-tête de cache : on le dit, sans inventer de verdict.
  if (!out.some((o) => o.layer === 'nginx') && /nginx/i.test(h.server ?? '')) {
    out.push({ layer: 'nginx', verdict: null, evidence: `server: ${h.server} — Nginx présent, mais il n'expose pas son état de cache` })
  }

  // 2. CDN / cache partagé : Cloudflare, Fastly, CloudFront, Vercel... (+ en-tête Age).
  // Plusieurs caches peuvent se succéder (ex. Cloudflare devant Vercel) : on garde CHAQUE verdict,
  // car « DYNAMIC » chez l'un et « HIT » chez l'autre racontent deux histoires différentes.
  const cdns: CacheLayerObservation[] = []
  for (const name of CDN_HEADERS) {
    if (h[name] === undefined) continue
    const verdict = parseVerdict(h[name])
    if (verdict) cdns.push({ layer: 'cdn', verdict, evidence: `${name}: ${h[name]}` })
  }
  const age = h.age !== undefined && /^\d+$/.test(h.age.trim()) ? Number(h.age.trim()) : null
  if (cdns.length === 0 && age !== null && age > 0 && !out.some((o) => o.layer === 'nginx' && o.verdict)) {
    cdns.push({ layer: 'cdn', verdict: 'HIT', evidence: `age: ${age} — une copie vieille de ${age} s a été servie par un cache partagé` })
  }
  out.push(...cdns)

  // 3. Cache applicatif (Redis, mémoire...) : visible seulement si l'application l'annonce.
  for (const [name, value] of Object.entries(h)) {
    if (!APP_HEADER_RE.test(name)) continue
    const verdict = parseVerdict(value)
    out.push({ layer: 'app', verdict, evidence: `${name}: ${value}` })
    break
  }

  // 4. Fichiers statiques / cache du navigateur : règles de fraîcheur + validateurs.
  const cc = parseCacheControl(h['cache-control'])
  const hasValidator = h.etag !== undefined || h['last-modified'] !== undefined
  if (conditional && status === 304) {
    out.push({ layer: 'static', verdict: 'REVALIDATED', evidence: `304 Not Modified — le serveur confirme que la copie est encore bonne (${h.etag ? `ETag ${h.etag}` : 'Last-Modified'})` })
  } else if (cc.directives.includes('no-store')) {
    out.push({ layer: 'static', verdict: 'BYPASS', evidence: 'cache-control: no-store — aucune copie ne doit être gardée' })
  } else if (cc.maxAge !== null && cc.maxAge > 0) {
    const imm = cc.directives.includes('immutable') ? ', immutable : jamais revalidé' : ''
    out.push({ layer: 'static', verdict: null, evidence: `cache-control: ${h['cache-control']} — copie fraîche ${cc.maxAge} s${imm}` })
  } else if (hasValidator) {
    out.push({ layer: 'static', verdict: null, evidence: `${h.etag ? `etag: ${h.etag}` : `last-modified: ${h['last-modified']}`} — revalidable (If-None-Match / If-Modified-Since), mais aucune durée de fraîcheur annoncée` })
  } else if (cc.directives.includes('no-cache')) {
    out.push({ layer: 'static', verdict: 'DYNAMIC', evidence: 'cache-control: no-cache — à revalider à chaque fois' })
  }
  return out
}

/** Secondes de fraîcheur restantes d'une réponse (0 = périmée d'emblée) ; null si le serveur n'en annonce aucune. */
export function freshnessLifetime(headers: Record<string, string>): number | null {
  const h: Record<string, string> = {}
  for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = v
  const cc = parseCacheControl(h['cache-control'])
  if (cc.directives.includes('no-cache')) return 0
  const age = h.age !== undefined && /^\d+$/.test(h.age.trim()) ? Number(h.age.trim()) : 0
  if (cc.maxAge !== null) return Math.max(0, cc.maxAge - age)
  if (h.expires) {
    const exp = Date.parse(h.expires)
    const now = h.date ? Date.parse(h.date) : Date.now()
    if (Number.isFinite(exp) && Number.isFinite(now)) return Math.max(0, Math.round((exp - now) / 1000))
  }
  return null
}

export type SeriesPosition = 'first' | 'repeat' | 'conditional'

/**
 * Verdict de la couche « fichiers statiques / cache du navigateur », déduit des RÈGLES de fraîcheur
 * (Cache-Control, ETag...) et du CODE DE STATUT. C'est ce qu'un cache ferait de cette réponse :
 *
 *   2xx 1er accès  → MISS        (rien en cache : on télécharge tout, puis la copie est gardée)
 *   2xx revu       → HIT         si la copie est encore fraîche (aucune requête réseau nécessaire)
 *                  → EXPIRED     si la fraîcheur est nulle/écoulée : il faut revalider
 *   304            → REVALIDATED (« ta copie est bonne », sans corps)
 *   3xx            → MISS        (une redirection est une réponse comme une autre)
 *   4xx / 5xx      → BYPASS      (les erreurs ne sont normalement pas conservées)
 */
export function staticObservation(
  pos: SeriesPosition,
  headers: Record<string, string>,
  status: number,
  firstHeaders: Record<string, string>
): CacheLayerObservation | null {
  if (status === 0) return null
  if (status >= 500) return { layer: 'static', verdict: 'BYPASS', evidence: `${status} : erreur serveur, jamais gardée en cache` }
  if (status >= 400) return { layer: 'static', verdict: 'BYPASS', evidence: `${status} : erreur client, normalement pas gardée en cache` }
  const f: Record<string, string> = {}
  for (const [k, v] of Object.entries(firstHeaders)) f[k.toLowerCase()] = v
  const cc = parseCacheControl(f['cache-control'])
  if (cc.directives.includes('no-store')) return { layer: 'static', verdict: 'BYPASS', evidence: 'cache-control: no-store : aucune copie autorisée' }
  const life = freshnessLifetime(firstHeaders)
  const validators = f.etag !== undefined || f['last-modified'] !== undefined

  if (pos === 'conditional') {
    if (status === 304) return { layer: 'static', verdict: 'REVALIDATED', evidence: '304 Not Modified : le serveur confirme que la copie est encore bonne (aucun corps envoyé)' }
    return { layer: 'static', verdict: 'MISS', evidence: `${status} : contenu complet renvoyé, la copie avait changé` }
  }
  if (status >= 300) return { layer: 'static', verdict: 'MISS', evidence: `${status} : redirection (${headers.location ?? headers.Location ?? '?'})` }
  if (pos === 'first') {
    return {
      layer: 'static',
      verdict: 'MISS',
      evidence: life && life > 0 ? `rien en cache : téléchargé, puis gardé ${life} s` : 'rien en cache : fichier téléchargé en entier'
    }
  }
  if (life !== null && life > 0) {
    return { layer: 'static', verdict: 'HIT', evidence: `copie fraîche (encore ≈ ${life} s) : réutilisée sans aucune requête réseau` }
  }
  if (validators || life === 0) {
    return { layer: 'static', verdict: 'EXPIRED', evidence: `fraîcheur nulle (${f['cache-control'] ?? 'aucune durée annoncée'}) : copie périmée, elle doit être revalidée à chaque accès` }
  }
  return { layer: 'static', verdict: 'MISS', evidence: 'ni durée de fraîcheur ni validateur : rien à réutiliser' }
}

/** Conseils pour les couches qui n'ont laissé AUCUNE trace dans les réponses. */
export function buildAdvice(detected: CacheLayerObservation[]): string[] {
  const advice: string[] = []
  const nginx = detected.find((d) => d.layer === 'nginx')
  const app = detected.find((d) => d.layer === 'app')
  if (!nginx || nginx.verdict === null) {
    advice.push(
      "Nginx : ajoute `add_header X-Cache-Status $upstream_cache_status always;` dans le bloc location qui utilise proxy_cache. Il affichera alors MISS, HIT, EXPIRED, STALE, BYPASS ou REVALIDATED."
    )
  }
  if (!app) {
    advice.push(
      "Redis (cache applicatif) : une base de données n'apparaît jamais dans HTTP. Ajoute un en-tête dans ton gateway, par exemple `res.set('X-Redis-Cache', cached ? 'HIT' : 'MISS')`, et NetLens l'affichera."
    )
  }
  return advice
}
