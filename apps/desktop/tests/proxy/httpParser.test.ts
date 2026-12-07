import { describe, expect, it } from 'vitest'
import { buildRawRequestText, buildRawResponseText, detectResourceType, statusColorClass } from '@main/proxy/httpParser'

describe('buildRawRequestText', () => {
  it('formate la ligne de requête et les en-têtes en casse conventionnelle', () => {
    const raw = buildRawRequestText('GET', '/index.html', { host: 'example.com', 'user-agent': 'NetLens' })
    expect(raw).toContain('GET /index.html HTTP/1.1')
    expect(raw).toContain('Host: example.com')
    expect(raw).toContain('User-Agent: NetLens')
  })
  it('ajoute le corps à la fin si fourni', () => {
    const raw = buildRawRequestText('POST', '/api', { 'content-type': 'application/json' }, '{"a":1}')
    expect(raw.endsWith('{"a":1}')).toBe(true)
  })
})

describe('buildRawResponseText', () => {
  it('formate la ligne de statut', () => {
    const raw = buildRawResponseText(200, 'OK', { 'content-type': 'text/html' })
    expect(raw.startsWith('HTTP/1.1 200 OK')).toBe(true)
  })
})

describe('detectResourceType', () => {
  it('détecte JSON via content-type', () => {
    expect(detectResourceType('application/json; charset=utf-8', 'http://a/x')).toBe('json')
  })
  it('détecte CSS via content-type', () => {
    expect(detectResourceType('text/css', 'http://a/x')).toBe('stylesheet')
  })
  it('se replie sur l\'extension de l\'URL si le content-type est absent', () => {
    expect(detectResourceType(undefined, 'http://a/script.js')).toBe('script')
    expect(detectResourceType(undefined, 'http://a/photo.png')).toBe('image')
  })
  it('retourne "other" en dernier recours', () => {
    expect(detectResourceType(undefined, 'http://a/inconnu')).toBe('other')
  })
})

describe('statusColorClass', () => {
  it('classe les familles de statuts HTTP', () => {
    expect(statusColorClass(200)).toContain('success')
    expect(statusColorClass(301)).toContain('accent-secondary')
    expect(statusColorClass(404)).toContain('warning')
    expect(statusColorClass(500)).toContain('danger')
    expect(statusColorClass(null)).toContain('muted')
  })
})
