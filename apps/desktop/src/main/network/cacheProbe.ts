import type { CacheLayerObservation, CacheProbeRequest, CacheProbeResult, ManualResponse } from '@shared/types'
import { sendManualRequest } from './manualClient'
import { validateHttpUrl } from './targetGuard'
import { buildAdvice, classifyResponse, staticObservation, type SeriesPosition } from './cacheVerdict'

/**
 * Sonde de cache : le panneau Réseau ne voit PAS le contenu des sites HTTPS (tunnel CONNECT
 * chiffré). Ici NetLens agit lui-même comme client TLS : il envoie quelques requêtes
 * bien choisies et lit les en-têtes de cache de chaque réponse.
 *
 *   #1 GET           → premier passage : en général MISS (le cache se remplit)
 *   #2 GET           → deuxième passage : HIT si une couche a gardé une copie
 *   #3 GET + If-None-Match → requête conditionnelle : 304 = REVALIDATED
 *   + même chose sur un fichier statique (script / CSS) trouvé dans la page
 */

const MAX_REDIRECTS = 5
const RELEVANT = [
  'cache-control', 'age', 'etag', 'last-modified', 'expires', 'vary', 'server', 'via',
  'x-cache', 'x-cache-status', 'x-proxy-cache', 'x-nginx-cache', 'cf-cache-status', 'x-served-by', 'x-vercel-cache'
]

function pickHeaders(headers: Record<string, string>): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = []
  for (const [name, value] of Object.entries(headers)) {
    const n = name.toLowerCase()
    if (RELEVANT.includes(n) || /^x-(redis|app|api|data|db)/.test(n) || /^x-cache-/.test(n)) out.push({ name: n, value })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

async function fetchOnce(url: string, headers: Record<string, string>, maxBodyBytes: number): Promise<ManualResponse> {
  return sendManualRequest({ method: 'GET', url, headers, body: '', viaProxy: false }, { maxBodyBytes, enforceGuard: true })
}

function toRequest(label: string, url: string, conditional: boolean, r: ManualResponse, pos: SeriesPosition, firstHeaders: Record<string, string>): CacheProbeRequest {
  const age = r.headers.age && /^\d+$/.test(r.headers.age.trim()) ? Number(r.headers.age.trim()) : null
  return {
    label,
    url,
    conditional,
    status: r.status,
    durationMs: r.durationMs,
    ageSeconds: age,
    // Couches annoncées par des en-têtes (Nginx, CDN, Redis) + verdict déduit des règles pour la couche statique.
    layers: r.error
      ? []
      : [
          ...classifyResponse(r.headers, r.status, conditional).filter((l) => l.layer !== 'static'),
          ...(staticObservation(pos, r.headers, r.status, firstHeaders) ? [staticObservation(pos, r.headers, r.status, firstHeaders)!] : [])
        ],
    headers: pickHeaders(r.headers),
    ...(r.error ? { error: r.error } : {})
  }
}

/** Premier script / feuille de style de la MÊME origine, pour illustrer le cache des fichiers statiques. */
export function findStaticAsset(html: string, pageUrl: string): string | null {
  const re = /(?:src|href)=["']([^"']+\.(?:js|css|mjs|woff2?|png|jpe?g|svg|webp))(?:\?[^"']*)?["']/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    try {
      const u = new URL(m[1], pageUrl)
      if (u.origin === new URL(pageUrl).origin) return u.toString()
    } catch {
      /* lien invalide : on passe au suivant */
    }
  }
  return null
}

export async function probeCache(inputUrl: string): Promise<CacheProbeResult> {
  const result: CacheProbeResult = { inputUrl, finalUrl: null, requests: [], staticUrl: null, detected: [], advice: [] }
  const guard = validateHttpUrl(inputUrl)
  if (!guard.ok) return { ...result, error: guard.reason }

  // Suivi des redirections (http → https, www...) pour sonder la vraie page.
  let url = guard.url.toString()
  let first: ManualResponse | null = null
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    first = await fetchOnce(url, { Accept: 'text/html,*/*' }, 256 * 1024)
    const loc = first.headers.location
    if (!first.error && first.status >= 300 && first.status < 400 && loc) {
      const next = validateHttpUrl(new URL(loc, url).toString())
      if (!next.ok) return { ...result, error: next.reason }
      url = next.url.toString()
      continue
    }
    break
  }
  if (!first || first.error) return { ...result, error: first?.error ?? 'Aucune réponse' }
  result.finalUrl = url

  const series = async (labelPrefix: string, target: string, firstResponse: ManualResponse | null): Promise<string> => {
    const r1 = firstResponse ?? (await fetchOnce(target, {}, 1024))
    result.requests.push(toRequest(`${labelPrefix} — 1er accès`, target, false, r1, 'first', r1.headers))
    const r2 = await fetchOnce(target, {}, 1024)
    result.requests.push(toRequest(`${labelPrefix} — 2e accès`, target, false, r2, 'repeat', r1.headers))
    // Requête conditionnelle à partir des validateurs vus dans la 1re réponse.
    const cond: Record<string, string> = {}
    if (r1.headers.etag) cond['If-None-Match'] = r1.headers.etag
    else if (r1.headers['last-modified']) cond['If-Modified-Since'] = r1.headers['last-modified']
    if (Object.keys(cond).length > 0) {
      const r3 = await fetchOnce(target, cond, 1024)
      result.requests.push(toRequest(`${labelPrefix} — conditionnelle`, target, true, r3, 'conditional', r1.headers))
    }
    return r1.body
  }

  const html = await series('Page', url, first)
  const asset = findStaticAsset(html, url)
  if (asset) {
    result.staticUrl = asset
    await series('Fichier statique', asset, null)
  }

  // Bilan : dernière observation par couche (les verdicts explicites priment sur les « sans verdict »).
  const byLayer = new Map<string, CacheLayerObservation>()
  for (const req of result.requests) {
    for (const o of req.layers) {
      // Clé = couche + nom de l'en-tête source : deux CDN en cascade restent distincts.
      const key = `${o.layer}:${o.evidence.split(':')[0]}`
      const prev = byLayer.get(key)
      if (!prev || o.verdict !== null || prev.verdict === null) byLayer.set(key, o)
    }
  }
  result.detected = [...byLayer.values()]
  result.advice = buildAdvice(result.detected)
  return result
}
