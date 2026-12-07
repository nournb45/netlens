import type { SameSitePolicy } from '@shared/types'

/**
 * Parseur d'en-tête Set-Cookie, écrit à la main à partir de la RFC 6265bis.
 * On ne traite qu'UN en-tête Set-Cookie à la fois (un serveur peut en
 * envoyer plusieurs, chacun sur sa propre ligne d'en-tête — c'est d'ailleurs
 * pour cette raison que Set-Cookie est un cas particulier : contrairement
 * aux autres en-têtes, il ne faut jamais les fusionner avec une virgule).
 */

export interface ParsedSetCookie {
  name: string
  value: string
  domain: string | null
  path: string
  expiresAt: string | null
  httpOnly: boolean
  secure: boolean
  sameSite: SameSitePolicy
}

export function parseSetCookie(headerValue: string): ParsedSetCookie | null {
  const parts = headerValue.split(';').map((p) => p.trim())
  const [nameValue, ...attributeParts] = parts
  const eqIndex = nameValue.indexOf('=')
  if (eqIndex === -1) return null

  const name = nameValue.slice(0, eqIndex).trim()
  const value = nameValue.slice(eqIndex + 1).trim()
  if (!name) return null

  const result: ParsedSetCookie = {
    name,
    value,
    domain: null,
    path: '/',
    expiresAt: null,
    httpOnly: false,
    secure: false,
    sameSite: 'unspecified'
  }

  for (const attr of attributeParts) {
    const [rawKey, ...rest] = attr.split('=')
    const key = rawKey.trim().toLowerCase()
    const attrValue = rest.join('=').trim()

    switch (key) {
      case 'domain':
        result.domain = attrValue.replace(/^\./, '').toLowerCase()
        break
      case 'path':
        result.path = attrValue || '/'
        break
      case 'expires': {
        const parsed = Date.parse(attrValue)
        if (!Number.isNaN(parsed)) result.expiresAt = new Date(parsed).toISOString()
        break
      }
      case 'max-age': {
        const seconds = Number.parseInt(attrValue, 10)
        if (!Number.isNaN(seconds)) {
          result.expiresAt = new Date(Date.now() + seconds * 1000).toISOString()
        }
        break
      }
      case 'httponly':
        result.httpOnly = true
        break
      case 'secure':
        result.secure = true
        break
      case 'samesite':
        if (/^strict$/i.test(attrValue)) result.sameSite = 'Strict'
        else if (/^lax$/i.test(attrValue)) result.sameSite = 'Lax'
        else if (/^none$/i.test(attrValue)) result.sameSite = 'None'
        break
      default:
        break
    }
  }

  return result
}

/**
 * Reconstruit l'en-tête Cookie à envoyer dans une requête, à partir d'une
 * liste de cookies déjà filtrés (domaine/chemin correspondants, non expirés).
 * Format : "nom1=valeur1; nom2=valeur2" — pas d'attributs ici, l'en-tête
 * Cookie d'une REQUÊTE ne contient jamais domain/path/expires/etc.
 */
export function buildCookieHeader(cookies: { name: string; value: string }[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ')
}

/** Un chemin de cookie "/app" couvre aussi "/app/x" mais pas "/application". */
export function pathMatches(cookiePath: string, requestPath: string): boolean {
  if (requestPath === cookiePath) return true
  if (!requestPath.startsWith(cookiePath)) return false
  if (cookiePath.endsWith('/')) return true
  return requestPath.charAt(cookiePath.length) === '/'
}

/** Un domaine de cookie "example.com" couvre "www.example.com" (sous-domaines). */
export function domainMatches(cookieDomain: string, requestHost: string): boolean {
  const host = requestHost.toLowerCase()
  const domain = cookieDomain.toLowerCase()
  if (host === domain) return true
  return host.endsWith(`.${domain}`)
}
