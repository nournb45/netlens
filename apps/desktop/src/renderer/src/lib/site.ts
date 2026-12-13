/**
 * Notion de « site actif » : l'hôte de la page affichée dans l'onglet courant.
 * Tous les panneaux d'analyse (DNS, Réseau, Cache, Cookies, Proxy) s'en servent
 * pour se caler automatiquement sur ce que l'utilisateur est en train de visiter.
 */
export interface ActiveSite {
  host: string
  url: string
  isHttps: boolean
  /** true si l'hôte est une adresse IP (pas de DNS à interroger, sauf résolution inverse) */
  isIp: boolean
}

/** Extrait le site d'une URL d'onglet ; null pour la page d'accueil interne ou une URL non web. */
export function parseSite(url: string | null | undefined): ActiveSite | null {
  if (!url) return null
  try {
    const u = new URL(url)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    const host = u.hostname.replace(/^\[|\]$/g, '')
    return {
      host,
      url: u.toString(),
      isHttps: u.protocol === 'https:',
      isIp: /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')
    }
  } catch {
    return null
  }
}

/**
 * Deux hôtes appartiennent-ils au « même site » ? On compare les deux derniers
 * libellés (google.com = www.google.com = mail.google.com). Approximation
 * volontaire : une vraie comparaison utiliserait la liste des suffixes publics
 * (.co.uk…), hors du périmètre pédagogique de l'outil.
 */
export function sameSite(a: string, b: string): boolean {
  const clean = (h: string): string => h.toLowerCase().replace(/^\./, '').replace(/\.$/, '')
  const [x, y] = [clean(a), clean(b)]
  if (x === y) return true
  const isIp = (h: string): boolean => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':')
  if (isIp(x) || isIp(y)) return false
  const tail = (h: string): string => h.split('.').slice(-2).join('.')
  return tail(x) === tail(y)
}
