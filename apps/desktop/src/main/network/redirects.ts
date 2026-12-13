/**
 * Suivi MANUEL des redirections HTTP.
 *
 * Un serveur peut répondre « va voir ailleurs » (301, 302, 303, 307, 308 +
 * en-tête Location). Un navigateur suit ces redirections en silence ; ici on
 * veut au contraire VOIR chaque saut, donc on les suit nous-mêmes, une requête
 * à la fois, en se protégeant de deux pièges :
 *   - la BOUCLE (A → B → A…) : on mémorise les URL déjà visitées ;
 *   - la chaîne interminable : plafond de MAX_HOPS requêtes.
 *
 * Le module ne fait aucun accès réseau : la requête réelle est injectée
 * (fetchHop), ce qui permet de le tester avec des réponses simulées.
 */

export const MAX_HOPS = 10

export const REDIRECT_STATUSES = [301, 302, 303, 307, 308]

export interface HopOutcome<T> {
  status: number
  location: string | null
  durationMs: number
  error?: string
  payload: T
}

export type StopReason = 'final' | 'loop' | 'max-hops' | 'error' | 'invalid-location'

export interface RedirectChain<T> {
  hops: { url: string; outcome: HopOutcome<T> }[]
  stopReason: StopReason
  /** Détail lisible quand stopReason n'est pas « final » */
  detail?: string
}

/** Normalise une URL pour comparer deux visites (le fragment #… n'est jamais envoyé au serveur). */
export function normalizeForLoop(url: string): string {
  const u = new URL(url)
  u.hash = ''
  return u.toString()
}

export async function followRedirects<T>(
  startUrl: string,
  fetchHop: (url: string) => Promise<HopOutcome<T>>,
  maxHops: number = MAX_HOPS,
  /** Valide chaque URL de redirection avant de la suivre (schéma, cible interne…). */
  validateNext?: (url: string) => string | null
): Promise<RedirectChain<T>> {
  const hops: RedirectChain<T>['hops'] = []
  const visited = new Set<string>()
  let current = startUrl

  for (let i = 0; i < maxHops; i++) {
    const key = normalizeForLoop(current)
    if (visited.has(key)) {
      return { hops, stopReason: 'loop', detail: `Boucle : ${current} a déjà été visitée` }
    }
    visited.add(key)

    const outcome = await fetchHop(current)
    hops.push({ url: current, outcome })

    if (outcome.error) return { hops, stopReason: 'error', detail: outcome.error }
    if (!REDIRECT_STATUSES.includes(outcome.status) || !outcome.location) {
      return { hops, stopReason: 'final' }
    }

    // Location peut être relative (« /fr/ ») : on la résout par rapport à l'URL courante.
    let next: string
    try {
      next = new URL(outcome.location, current).toString()
    } catch {
      return { hops, stopReason: 'invalid-location', detail: `Location invalide : ${outcome.location}` }
    }
    const refusal = validateNext?.(next)
    if (refusal) return { hops, stopReason: 'invalid-location', detail: refusal }
    current = next
  }

  return { hops, stopReason: 'max-hops', detail: `Plus de ${maxHops} redirections : chaîne interrompue` }
}

/** Classe une redirection pour l'expliquer : upgrade HTTPS, ajout de www, changement d'hôte, simple chemin. */
export function classifyRedirect(from: string, to: string): 'https-upgrade' | 'www' | 'host-change' | 'path' | 'other' {
  try {
    const a = new URL(from)
    const b = new URL(to)
    if (a.protocol === 'http:' && b.protocol === 'https:' && a.hostname === b.hostname) return 'https-upgrade'
    if (a.hostname !== b.hostname) {
      const strip = (h: string): string => h.replace(/^www\./, '')
      return strip(a.hostname) === strip(b.hostname) ? 'www' : 'host-change'
    }
    return 'path'
  } catch {
    return 'other'
  }
}
