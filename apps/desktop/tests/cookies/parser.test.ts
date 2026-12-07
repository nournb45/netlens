import { describe, expect, it } from 'vitest'
import { buildCookieHeader, domainMatches, parseSetCookie, pathMatches } from '@main/cookies/parser'

describe('parseSetCookie', () => {
  it('parse nom/valeur simples', () => {
    const c = parseSetCookie('session=abc123')
    expect(c?.name).toBe('session')
    expect(c?.value).toBe('abc123')
    expect(c?.path).toBe('/')
    expect(c?.sameSite).toBe('unspecified')
  })

  it('parse tous les attributs standards', () => {
    const c = parseSetCookie(
      'id=42; Domain=example.com; Path=/app; HttpOnly; Secure; SameSite=Strict'
    )
    expect(c).toMatchObject({
      name: 'id',
      value: '42',
      domain: 'example.com',
      path: '/app',
      httpOnly: true,
      secure: true,
      sameSite: 'Strict'
    })
  })

  it('retire le point de tête du Domain', () => {
    const c = parseSetCookie('a=b; Domain=.example.com')
    expect(c?.domain).toBe('example.com')
  })

  it('calcule expiresAt depuis Max-Age', () => {
    const before = Date.now()
    const c = parseSetCookie('a=b; Max-Age=60')
    expect(c?.expiresAt).not.toBeNull()
    const expiresAt = new Date(c!.expiresAt as string).getTime()
    expect(expiresAt).toBeGreaterThanOrEqual(before + 59_000)
    expect(expiresAt).toBeLessThanOrEqual(before + 61_000)
  })

  it('retourne null pour un en-tête sans signe =', () => {
    expect(parseSetCookie('invalide')).toBeNull()
  })
})

describe('domainMatches', () => {
  it('correspond au domaine exact', () => {
    expect(domainMatches('example.com', 'example.com')).toBe(true)
  })
  it('correspond à un sous-domaine', () => {
    expect(domainMatches('example.com', 'www.example.com')).toBe(true)
  })
  it('refuse un domaine non apparenté', () => {
    expect(domainMatches('example.com', 'evil.com')).toBe(false)
  })
})

describe('pathMatches', () => {
  it('correspond au chemin exact', () => {
    expect(pathMatches('/app', '/app')).toBe(true)
  })
  it('correspond à un sous-chemin', () => {
    expect(pathMatches('/app', '/app/sub')).toBe(true)
  })
  it('refuse un chemin voisin non hiérarchique', () => {
    expect(pathMatches('/app', '/application')).toBe(false)
  })
})

describe('buildCookieHeader', () => {
  it('assemble plusieurs cookies séparés par "; "', () => {
    expect(buildCookieHeader([{ name: 'a', value: '1' }, { name: 'b', value: '2' }])).toBe('a=1; b=2')
  })
})
