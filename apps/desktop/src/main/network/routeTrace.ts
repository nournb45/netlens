import { isIP } from 'node:net'
import type { DnsRecord, RedirectHop, RouteTrace } from '@shared/types'
import { lookupWithCache } from '@main/dns/cache'
import { loadSettings } from '@main/settings'
import { isBlacklisted } from '@main/proxy/rules'
import { sendManualRequest } from './manualClient'
import { followRedirects, type HopOutcome, type RedirectChain } from './redirects'
import { buildRouteSteps, type DnsObservation, type HopPayload } from './routeAssemble'
import { validateHttpUrl, validateResolvedAddress } from './targetGuard'

/**
 * Tracé de route d'une URL : COLLECTE des observations réelles (DNS + HTTP),
 * puis assemblage via buildRouteSteps (voir routeAssemble.ts).
 *
 *   Navigateur → cache DNS → serveur DNS (+ CNAME) → IP → proxy NetLens
 *     → [redirections] → [CDN / reverse proxy] → serveur d'origine → réponse
 */

// ---------------------------------------------------------------------------
// 3. Collecte réelle (DNS + HTTP)
// ---------------------------------------------------------------------------

const MAX_CNAME_DEPTH = 5

async function observeDns(host: string): Promise<DnsObservation> {
  if (isIP(host.replace(/^\[|\]$/g, '')) !== 0) {
    return { host, literal: true, fromCache: false, server: '—', ms: 0, ips: [host], ttl: null, cnames: [] }
  }
  const a = await lookupWithCache(host, 'A')
  const ips = a.records.map((r: DnsRecord) => r.value)

  // Chaîne d'alias : on suit les CNAME successifs (avec un plafond anti-boucle).
  const cnames: string[] = []
  if (a.server !== 'hosts (local)') {
    let current = host
    for (let i = 0; i < MAX_CNAME_DEPTH; i++) {
      const c = await lookupWithCache(current, 'CNAME')
      const next = c.records[0]?.value?.replace(/\.$/, '')
      if (!next || cnames.includes(next)) break
      cnames.push(next)
      current = next
    }
  }

  return {
    host,
    literal: false,
    fromCache: a.fromCache,
    server: a.server,
    ms: a.resolutionMs,
    ips,
    ttl: typeof a.records[0]?.ttl === 'number' ? (a.records[0].ttl as number) : null,
    cnames,
    error: ips.length === 0 ? a.error : undefined
  }
}

const emptyPayload: HopPayload = { headers: {}, bodyBytes: 0 }

/**
 * Trace réellement le chemin d'une URL. Les requêtes de test partent EN
 * DIRECT (pas via le proxy) : pour le HTTPS, c'est la seule façon de lire les
 * en-têtes de réponse, puisque NetLens est alors lui-même le client TLS.
 */
export async function traceRoute(inputUrl: string): Promise<RouteTrace> {
  const started = Date.now()
  const check = validateHttpUrl(inputUrl)
  if (!check.ok) {
    return { inputUrl, finalUrl: null, steps: [], hops: [], totalMs: 0, finalIp: null, error: check.reason }
  }

  const settings = loadSettings()
  const startHost = check.url.hostname
  const blacklisted = isBlacklisted(startHost)

  const dns: DnsObservation[] = []
  const ipByHost = new Map<string, string>()

  const resolveHost = async (host: string): Promise<{ ip: string | null; error?: string }> => {
    let obs = dns.find((d) => d.host === host)
    if (!obs) {
      obs = await observeDns(host)
      dns.push(obs)
    }
    const ip = obs.ips[0] ?? null
    if (!ip) return { ip: null, error: obs.error ?? `Résolution DNS impossible pour ${host}` }
    const verdict = validateResolvedAddress(host, ip)
    if (!verdict.ok) return { ip: null, error: verdict.reason }
    ipByHost.set(host, ip)
    return { ip }
  }

  let chain: RedirectChain<HopPayload>
  if (blacklisted) {
    chain = { hops: [], stopReason: 'final' }
  } else {
    chain = await followRedirects<HopPayload>(
      inputUrl,
      async (url): Promise<HopOutcome<HopPayload>> => {
        const t0 = Date.now()
        const host = new URL(url).hostname
        const resolved = await resolveHost(host)
        if (!resolved.ip) {
          return { status: 0, location: null, durationMs: Date.now() - t0, error: resolved.error, payload: emptyPayload }
        }
        const res = await sendManualRequest(
          { method: 'GET', url, headers: { accept: '*/*', 'user-agent': 'NetLens-RouteTracer' }, body: '', viaProxy: false },
          { maxBodyBytes: 64 * 1024, resolvedIp: resolved.ip, enforceGuard: true }
        )
        const location = res.headers['location'] ?? null
        return {
          status: res.status,
          location,
          durationMs: res.durationMs,
          error: res.error,
          payload: {
            headers: res.headers,
            tls: res.tls,
            remoteAddress: res.remoteAddress,
            bodyBytes: Buffer.byteLength(res.body)
          }
        }
      },
      undefined,
      (next) => {
        const v = validateHttpUrl(next)
        return v.ok ? null : v.reason
      }
    )
  }

  const totalMs = Date.now() - started
  const steps = buildRouteSteps({
    inputUrl,
    dns,
    proxy: { mode: settings.proxy.mode, port: settings.proxy.port, blacklisted },
    chain,
    totalMs
  })

  const last = chain.hops[chain.hops.length - 1]
  const finalIp = last ? (ipByHost.get(new URL(last.url).hostname) ?? null) : null
  const hops: RedirectHop[] = chain.hops.map((h) => ({
    url: h.url,
    status: h.outcome.status,
    location: h.outcome.location,
    durationMs: h.outcome.durationMs
  }))

  return {
    inputUrl,
    finalUrl: last && stopIsFinal(chain) ? last.url : null,
    steps,
    hops,
    totalMs,
    finalIp,
    error: chain.stopReason === 'error' ? chain.detail : undefined
  }
}

function stopIsFinal(chain: RedirectChain<HopPayload>): boolean {
  return chain.stopReason === 'final'
}
