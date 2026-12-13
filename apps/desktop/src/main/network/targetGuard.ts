import { isIP } from 'node:net'

/**
 * Garde-fou sur les cibles des outils de test (client manuel, tracé de route).
 *
 * Pourquoi : un outil capable de contacter n'importe quelle URL peut être
 * détourné pour atteindre des services INTERNES du réseau de l'utilisateur
 * (routeur, NAS, API de métadonnées cloud 169.254.169.254…) — c'est la classe
 * d'attaques « SSRF ». On autorise donc :
 *   - Internet public,
 *   - la boucle locale (localhost, 127.0.0.0/8, ::1) : c'est là que vivent les
 *     conteneurs du lab Docker,
 * et on refuse les plages privées / link-local / non routables.
 */

export function isLoopback(ip: string): boolean {
  if (ip === '::1') return true
  return /^127\./.test(ip)
}

/** true pour les adresses privées, link-local, CGNAT ou non routables (hors loopback). */
export function isPrivateAddress(ip: string): boolean {
  if (isLoopback(ip)) return false
  if (isIP(ip) === 6) {
    const lower = ip.toLowerCase()
    return lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || lower === '::'
  }
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return (
    a === 10 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  )
}

export type GuardResult = { ok: true; url: URL } | { ok: false; reason: string }

/** Valide une URL saisie : syntaxe correcte, schéma http/https uniquement. */
export function validateHttpUrl(input: string): GuardResult {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return { ok: false, reason: 'URL invalide' }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: `Schéma « ${url.protocol.replace(':', '')} » refusé : seuls http et https sont autorisés` }
  }
  if (!url.hostname) return { ok: false, reason: 'URL sans nom d\'hôte' }
  // Un littéral IP privé est refusé dès la saisie (inutile d'attendre le DNS).
  const literal = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(literal) !== 0 && isPrivateAddress(literal)) {
    return { ok: false, reason: `Adresse privée ${literal} refusée (réseau interne non autorisé)` }
  }
  return { ok: true, url }
}

/** Vérifie l'adresse obtenue APRÈS résolution DNS (un nom public peut pointer vers une IP interne). */
export function validateResolvedAddress(host: string, ip: string): { ok: true } | { ok: false; reason: string } {
  if (isPrivateAddress(ip)) {
    return { ok: false, reason: `${host} résout vers l'adresse privée ${ip} : cible interne refusée` }
  }
  return { ok: true }
}
