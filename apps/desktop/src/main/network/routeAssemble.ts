import type { ProxyMode, RouteStep, TlsInfo } from '@shared/types'
import { classifyRedirect, REDIRECT_STATUSES, type RedirectChain } from './redirects'

/**
 * Partie PURE du tracé de route (aucun accès réseau, aucune dépendance à
 * Electron) : détection des intermédiaires et assemblage des étapes à partir
 * d'observations. Séparée de routeTrace.ts pour pouvoir être testée avec des
 * données simulées.
 */

// ---------------------------------------------------------------------------
// 1. Détection des intermédiaires
// ---------------------------------------------------------------------------

export interface Intermediary {
  name: string
  /** Indice qui a permis la détection (en-tête = valeur) */
  evidence: string
  kind: 'cdn' | 'reverse-proxy' | 'cache'
}

/**
 * Un intermédiaire (CDN, reverse proxy, cache) s'annonce souvent dans les
 * en-têtes de réponse : Server, Via, X-Cache, CF-RAY… On ne détecte donc QUE
 * ce qui se déclare ; un intermédiaire « transparent » reste invisible.
 */
export function detectIntermediaries(headers: Record<string, string>): Intermediary[] {
  const h: Record<string, string> = {}
  for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = v
  const found: Intermediary[] = []
  const add = (i: Intermediary): void => {
    if (!found.some((f) => f.name === i.name)) found.push(i)
  }

  if (h['cf-ray'] || /cloudflare/i.test(h['server'] ?? '')) {
    add({ name: 'Cloudflare', kind: 'cdn', evidence: h['cf-ray'] ? `cf-ray = ${h['cf-ray']}` : `server = ${h['server']}` })
  }
  if (h['x-amz-cf-id'] || /cloudfront/i.test(`${h['via'] ?? ''} ${h['x-cache'] ?? ''}`)) {
    add({ name: 'Amazon CloudFront', kind: 'cdn', evidence: h['x-amz-cf-id'] ? `x-amz-cf-id = ${h['x-amz-cf-id']}` : `via = ${h['via']}` })
  }
  if (h['x-vercel-id']) add({ name: 'Vercel', kind: 'cdn', evidence: `x-vercel-id = ${h['x-vercel-id']}` })
  if (/akamai/i.test(h['server'] ?? '') || Object.keys(h).some((k) => k.startsWith('x-akamai'))) {
    add({ name: 'Akamai', kind: 'cdn', evidence: h['server'] ? `server = ${h['server']}` : 'en-tête x-akamai-*' })
  }
  if (/fastly/i.test(`${h['via'] ?? ''} ${h['x-served-by'] ?? ''} ${h['x-fastly-request-id'] ?? ''}`) || h['x-fastly-request-id']) {
    add({ name: 'Fastly', kind: 'cdn', evidence: h['x-served-by'] ? `x-served-by = ${h['x-served-by']}` : `via = ${h['via']}` })
  }
  // Lab NetLens : Nginx en reverse proxy devant deux Apache.
  if (h['x-cache-status']) {
    add({ name: 'Reverse proxy avec cache (Nginx proxy_cache)', kind: 'reverse-proxy', evidence: `x-cache-status = ${h['x-cache-status']}` })
  }
  if (h['x-served-by'] && !found.some((f) => f.name === 'Fastly')) {
    add({ name: 'Répartiteur de charge (load balancer)', kind: 'reverse-proxy', evidence: `x-served-by = ${h['x-served-by']}` })
  }
  if (h['via'] && found.length === 0) {
    add({ name: 'Proxy / cache intermédiaire', kind: 'reverse-proxy', evidence: `via = ${h['via']}` })
  }
  if (h['x-cache'] && found.length === 0) {
    add({ name: 'Cache intermédiaire', kind: 'cache', evidence: `x-cache = ${h['x-cache']}` })
  }
  return found
}

// ---------------------------------------------------------------------------
// 2. Assemblage des étapes (pur)
// ---------------------------------------------------------------------------

export interface DnsObservation {
  host: string
  /** true si le nom est déjà une adresse IP : aucune résolution DNS n'a lieu */
  literal: boolean
  fromCache: boolean
  server: string
  ms: number
  ips: string[]
  ttl: number | null
  /** Chaîne d'alias CNAME rencontrée (peut être vide) */
  cnames: string[]
  error?: string
}

export interface HopPayload {
  headers: Record<string, string>
  tls?: TlsInfo
  remoteAddress?: string
  bodyBytes: number
}

export interface RouteInput {
  inputUrl: string
  dns: DnsObservation[]
  proxy: { mode: ProxyMode; port: number; blacklisted: boolean }
  chain: RedirectChain<HopPayload>
  totalMs: number
}

const STATUS_TEXT: Record<number, string> = {
  200: 'OK',
  204: 'No Content',
  301: 'Moved Permanently',
  302: 'Found',
  303: 'See Other',
  304: 'Not Modified',
  307: 'Temporary Redirect',
  308: 'Permanent Redirect',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable'
}

const REDIRECT_EXPLANATION: Record<ReturnType<typeof classifyRedirect>, string> = {
  'https-upgrade':
    'Le serveur impose HTTPS : même hôte, mais le schéma passe de http à https. Une requête en clair est donc toujours suivie d\'une 2e requête chiffrée.',
  www: 'Le serveur redirige vers la forme canonique du nom (avec ou sans « www ») pour qu\'une seule adresse fasse référence.',
  'host-change': 'Le contenu est servi par un autre nom de domaine : le navigateur doit repartir de zéro (nouvelle résolution DNS, nouvelle connexion).',
  path: 'Le serveur renvoie vers un autre chemin du même site (page déplacée, slash final, langue…).',
  other: 'Le serveur indique une nouvelle adresse pour cette ressource.'
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} o`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`
  return `${(n / 1024 / 1024).toFixed(2)} Mo`
}

function pushDnsSteps(steps: RouteStep[], d: DnsObservation, index: number): void {
  const id = `dns-${index}`
  if (d.literal) {
    steps.push({
      id,
      kind: 'dns',
      title: `Pas de DNS : ${d.host}`,
      explanation: "L'adresse est déjà une IP : aucune traduction nom → adresse n'est nécessaire.",
      details: [{ label: 'Adresse', value: d.host }],
      durationMs: 0,
      status: 'ok'
    })
    return
  }

  if (d.fromCache && !d.error) {
    steps.push({
      id,
      kind: 'dns-cache',
      title: `Cache DNS NetLens : ${d.host}`,
      explanation:
        'HIT : ce nom a été résolu récemment et son enregistrement est encore valide (TTL non expiré). Aucune question n\'est posée à un serveur DNS.',
      details: [
        { label: 'Adresse(s)', value: d.ips.join(', ') || '—' },
        ...(d.ttl !== null ? [{ label: 'TTL d\'origine', value: `${d.ttl} s` }] : []),
        ...(d.cnames.length ? [{ label: 'Alias CNAME', value: d.cnames.join(' → ') }] : [])
      ],
      durationMs: d.ms,
      status: 'ok'
    })
    return
  }

  steps.push({
    id: `${id}-cache`,
    kind: 'dns-cache',
    title: `Cache DNS NetLens : ${d.host}`,
    explanation: 'MISS : ce nom n\'est pas (ou plus) en cache, il faut interroger un serveur DNS.',
    details: [{ label: 'Résultat', value: 'absent du cache' }],
    durationMs: 0,
    status: 'ok'
  })
  steps.push({
    id,
    kind: 'dns',
    title: d.error ? `Résolution DNS échouée : ${d.host}` : `Serveur DNS : ${d.host}`,
    explanation: d.error
      ? `Le serveur DNS n'a pas pu traduire ce nom : ${d.error}`
      : 'Le serveur DNS traduit le nom en adresse IP. Si le nom est un alias (CNAME), la requête suit la chaîne d\'alias jusqu\'à une adresse (enregistrement A).',
    details: [
      { label: 'Serveur interrogé', value: d.server },
      ...(d.cnames.length ? [{ label: 'Chaîne CNAME', value: [d.host, ...d.cnames].join(' → ') }] : []),
      { label: 'Adresse(s) obtenue(s)', value: d.ips.join(', ') || '—' },
      ...(d.ttl !== null ? [{ label: 'TTL', value: `${d.ttl} s` }] : [])
    ],
    durationMs: d.ms,
    status: d.error || d.ips.length === 0 ? 'error' : 'ok'
  })
}

function proxyStep(input: RouteInput, isHttps: boolean): RouteStep {
  const { mode, port, blacklisted } = input.proxy
  if (blacklisted) {
    return {
      id: 'proxy',
      kind: 'proxy',
      title: 'Proxy NetLens : BLOQUÉ',
      explanation:
        'Le domaine figure dans la liste noire : le proxy répond lui-même par une page 403 et ne contacte jamais le serveur. Le chemin s\'arrête ici.',
      details: [
        { label: 'Écoute', value: `127.0.0.1:${port}` },
        { label: 'Décision', value: 'liste noire → 403' }
      ],
      durationMs: 0,
      status: 'warning'
    }
  }
  if (mode === 'direct') {
    return {
      id: 'proxy',
      kind: 'proxy',
      title: 'Proxy NetLens contourné',
      explanation:
        'Mode « Direct » : le navigateur contacte le serveur sans intermédiaire. Le trafic n\'est ni journalisé, ni mis en cache, ni filtré.',
      details: [{ label: 'Mode', value: 'Direct' }],
      durationMs: 0,
      status: 'warning'
    }
  }
  return {
    id: 'proxy',
    kind: 'proxy',
    title: 'Proxy NetLens',
    explanation: isHttps
      ? "Le navigateur demande au proxy d'ouvrir un tunnel (méthode CONNECT) vers le serveur. Ensuite le proxy ne fait que relayer des octets chiffrés : il ne peut ni lire ni mettre en cache le contenu."
      : 'Le navigateur envoie la requête au proxy local. Il applique la liste noire, consulte le cache HTTP, applique les règles d\'en-têtes, puis relaie vers le serveur et journalise l\'échange.',
    details: [
      { label: 'Écoute', value: `127.0.0.1:${port}` },
      { label: 'Mode', value: mode === 'upstream' ? 'Proxy amont' : 'NetLens' },
      {
        label: 'Visibilité dans la navigation',
        value: isHttps ? 'hôte + port seulement (tunnel chiffré)' : 'requête et réponse complètes'
      }
    ],
    durationMs: 0,
    status: isHttps ? 'unobservable' : 'ok'
  }
}

/**
 * Assemble la liste ordonnée des étapes à partir des observations. Fonction
 * PURE (aucun accès réseau) : c'est ce qui la rend testable avec des données
 * simulées.
 */
export function buildRouteSteps(input: RouteInput): RouteStep[] {
  const steps: RouteStep[] = []
  let startUrl: URL | null = null
  try {
    startUrl = new URL(input.inputUrl)
  } catch {
    /* l'URL a été validée en amont */
  }

  steps.push({
    id: 'client',
    kind: 'client',
    title: 'Navigateur NetLens',
    explanation: "Point de départ : l'utilisateur demande une page. Le navigateur doit d'abord savoir QUELLE machine contacter.",
    details: [
      { label: 'URL saisie', value: input.inputUrl },
      { label: 'Méthode', value: 'GET' }
    ],
    durationMs: null,
    status: 'ok'
  })

  // Domaine bloqué : le proxy répond avant toute résolution DNS.
  if (input.proxy.blacklisted) {
    steps.push(proxyStep(input, startUrl?.protocol === 'https:'))
    return steps
  }

  const dnsEmitted = new Set<string>()
  let proxyEmitted = false

  input.chain.hops.forEach((hop, i) => {
    const url = new URL(hop.url)
    const isHttps = url.protocol === 'https:'

    // DNS (une seule fois par nom d'hôte rencontré)
    if (!dnsEmitted.has(url.hostname)) {
      dnsEmitted.add(url.hostname)
      const d = input.dns.find((x) => x.host === url.hostname)
      if (d) pushDnsSteps(steps, d, dnsEmitted.size)
    }
    if (!proxyEmitted) {
      proxyEmitted = true
      steps.push(proxyStep(input, isHttps))
    }

    const { outcome } = hop
    const payload = outcome.payload

    if (outcome.error) {
      steps.push({
        id: `error-${i}`,
        kind: 'origin',
        title: 'Échec de la connexion',
        explanation: `La requête vers ${url.host} n'a pas abouti : ${outcome.error}`,
        details: [{ label: 'URL', value: hop.url }],
        durationMs: outcome.durationMs,
        status: 'error'
      })
      return
    }

    // TLS (visible ici car NetLens est le client TLS de cette requête de test)
    if (isHttps && payload.tls) {
      const t = payload.tls
      steps.push({
        id: `tls-${i}`,
        kind: 'tls',
        title: `TLS : ${t.protocol ?? 'chiffrement'}`,
        explanation:
          'Avant tout échange HTTP, le client et le serveur négocient une connexion chiffrée et le serveur prouve son identité par un certificat signé par une autorité de confiance.',
        details: [
          { label: 'Protocole', value: t.protocol ?? '—' },
          { label: 'Suite de chiffrement', value: t.cipher ?? '—' },
          { label: 'Certificat pour', value: t.subject ?? '—' },
          { label: 'Émis par', value: t.issuer ?? '—' },
          { label: 'Valide jusqu\'au', value: t.validTo ?? '—' },
          { label: 'Chaîne de confiance', value: t.authorized ? 'valide' : 'NON valide' }
        ],
        durationMs: null,
        status: t.authorized ? 'ok' : 'warning'
      })
    }

    const isRedirect = REDIRECT_STATUSES.includes(outcome.status) && outcome.location
    if (isRedirect) {
      let target = outcome.location as string
      try {
        target = new URL(outcome.location as string, hop.url).toString()
      } catch {
        /* conservé tel quel */
      }
      const kind = classifyRedirect(hop.url, target)
      steps.push({
        id: `redirect-${i}`,
        kind: 'redirect',
        title: `${outcome.status} ${STATUS_TEXT[outcome.status] ?? ''} → ${new URL(target, hop.url).host}`.trim(),
        explanation: REDIRECT_EXPLANATION[kind],
        details: [
          { label: 'Requête', value: `GET ${hop.url}` },
          { label: 'Location', value: target },
          { label: 'Durée', value: `${outcome.durationMs} ms` },
          ...(payload.remoteAddress ? [{ label: 'Serveur contacté', value: payload.remoteAddress }] : [])
        ],
        durationMs: outcome.durationMs,
        status: 'ok'
      })
      return
    }

    // --- Réponse finale ---------------------------------------------------------
    const h: Record<string, string> = {}
    for (const [k, v] of Object.entries(payload.headers)) h[k.toLowerCase()] = v

    const intermediaries = detectIntermediaries(payload.headers)
    if (intermediaries.length === 0) {
      steps.push({
        id: `intermediary-${i}`,
        kind: 'intermediary',
        title: 'Intermédiaire : aucun détecté',
        explanation:
          "Aucun en-tête révélateur (Via, X-Cache, CF-RAY…) : la réponse semble venir directement du serveur. Un intermédiaire « transparent » resterait toutefois invisible.",
        details: [{ label: 'En-têtes examinés', value: 'server, via, x-cache, x-served-by, cf-ray…' }],
        durationMs: null,
        status: 'unobservable'
      })
    } else {
      intermediaries.forEach((m, j) =>
        steps.push({
          id: `intermediary-${i}-${j}`,
          kind: 'intermediary',
          title: `${m.kind === 'cdn' ? 'CDN' : m.kind === 'cache' ? 'Cache' : 'Reverse proxy'} : ${m.name}`,
          explanation:
            m.kind === 'cdn'
              ? "Un réseau de diffusion de contenu (CDN) répond à la place du serveur d'origine, depuis un point de présence proche de l'utilisateur."
              : m.kind === 'cache'
                ? 'Un cache intermédiaire a pu fournir la réponse sans solliciter le serveur d\'origine.'
                : "Un reverse proxy reçoit la requête au nom du serveur d'origine : il peut répartir la charge, mettre en cache ou filtrer avant de transmettre.",
          details: [{ label: 'Indice', value: m.evidence }],
          durationMs: null,
          status: 'ok'
        })
      )
    }

    steps.push({
      id: `origin-${i}`,
      kind: 'origin',
      title: `Serveur d'origine : ${h['server'] ?? url.host}`,
      explanation:
        "Le serveur qui produit réellement la réponse. Son nom logiciel (en-tête Server) permet de reconnaître Apache, Nginx, etc., quand il le déclare.",
      details: [
        { label: 'Hôte', value: url.host },
        ...(payload.remoteAddress ? [{ label: 'Adresse IP contactée', value: payload.remoteAddress }] : []),
        ...(h['server'] ? [{ label: 'Logiciel (Server)', value: h['server'] }] : []),
        ...(h['x-powered-by'] ? [{ label: 'X-Powered-By', value: h['x-powered-by'] }] : [])
      ],
      durationMs: null,
      status: 'ok'
    })

    steps.push({
      id: `response-${i}`,
      kind: 'response',
      title: `Réponse ${outcome.status} ${STATUS_TEXT[outcome.status] ?? ''}`.trim(),
      explanation:
        outcome.status >= 400
          ? "Le serveur a répondu, mais par une erreur : la requête a bien traversé tout le chemin, c'est la ressource ou le serveur qui pose problème."
          : 'La réponse remonte le même chemin en sens inverse jusqu\'au navigateur.',
      details: [
        { label: 'Statut', value: `${outcome.status} ${STATUS_TEXT[outcome.status] ?? ''}`.trim() },
        ...(h['content-type'] ? [{ label: 'Type', value: h['content-type'] }] : []),
        { label: 'Taille lue', value: h['content-length'] ? `${fmtBytes(Number(h['content-length']))} (Content-Length)` : fmtBytes(payload.bodyBytes) },
        ...(h['cache-control'] ? [{ label: 'Cache-Control', value: h['cache-control'] }] : []),
        ...(h['etag'] ? [{ label: 'ETag', value: h['etag'] }] : []),
        ...(h['age'] ? [{ label: 'Age', value: `${h['age']} s` }] : []),
        { label: 'Durée de cette requête', value: `${outcome.durationMs} ms` },
        { label: 'Durée totale du chemin', value: `${input.totalMs} ms` }
      ],
      durationMs: input.totalMs,
      status: outcome.status >= 500 ? 'error' : outcome.status >= 400 ? 'warning' : 'ok'
    })
  })

  const { stopReason, detail } = input.chain
  if (stopReason === 'loop' || stopReason === 'max-hops' || stopReason === 'invalid-location') {
    steps.push({
      id: 'chain-stop',
      kind: 'redirect',
      title:
        stopReason === 'loop' ? 'Boucle de redirections' : stopReason === 'max-hops' ? 'Trop de redirections' : 'Redirection refusée',
      explanation:
        stopReason === 'loop'
          ? 'Le serveur renvoie le client vers une adresse déjà visitée : sans protection, il tournerait indéfiniment. Les navigateurs s\'arrêtent aussi (ERR_TOO_MANY_REDIRECTS).'
          : stopReason === 'max-hops'
            ? 'La chaîne dépasse la limite de sauts autorisée : le suivi est interrompu pour éviter une chaîne sans fin.'
            : "La redirection pointe vers une adresse que NetLens refuse de suivre (schéma non http(s) ou cible interne).",
      details: [{ label: 'Détail', value: detail ?? '—' }],
      durationMs: null,
      status: 'error'
    })
  }

  return steps
}

