import { describe, expect, it } from 'vitest'
import { buildAdvice, classifyResponse, freshnessLifetime, parseCacheControl, parseVerdict, staticObservation } from '@main/network/cacheVerdict'
import { findStaticAsset } from '@main/network/cacheProbe'

describe('parseVerdict', () => {
  it('lit les verdicts Nginx / Cloudflare / CloudFront', () => {
    expect(parseVerdict('HIT')).toBe('HIT')
    expect(parseVerdict('MISS')).toBe('MISS')
    expect(parseVerdict('EXPIRED')).toBe('EXPIRED')
    expect(parseVerdict('Miss from cloudfront')).toBe('MISS')
    expect(parseVerdict('Hit from cloudfront')).toBe('HIT')
    expect(parseVerdict('DYNAMIC')).toBe('DYNAMIC')
    expect(parseVerdict('UPDATING')).toBe('STALE')
  })
  it('« HIT, MISS » en cascade : un MISS quelque part n’est pas un HIT global', () => {
    expect(parseVerdict('HIT, MISS')).toBe('MISS')
    expect(parseVerdict('HIT, HIT')).toBe('HIT')
  })
  it('valeur sans verdict', () => {
    expect(parseVerdict('cache-01')).toBeNull()
  })
})

describe('parseCacheControl', () => {
  it('préfère s-maxage (cache partagé) à max-age', () => {
    expect(parseCacheControl('public, max-age=60, s-maxage=600').maxAge).toBe(600)
    expect(parseCacheControl(undefined).maxAge).toBeNull()
  })
})

describe('classifyResponse', () => {
  it('Nginx : X-Cache-Status explicite', () => {
    const l = classifyResponse({ 'X-Cache-Status': 'EXPIRED', server: 'nginx' }, 200, false)
    expect(l.find((o) => o.layer === 'nginx')?.verdict).toBe('EXPIRED')
  })
  it('Nginx sans en-tête de cache : détecté mais sans verdict', () => {
    const l = classifyResponse({ server: 'nginx/1.25' }, 200, false)
    expect(l.find((o) => o.layer === 'nginx')).toMatchObject({ verdict: null })
  })
  it('CDN : cf-cache-status HIT', () => {
    const l = classifyResponse({ 'cf-cache-status': 'HIT', age: '120' }, 200, false)
    expect(l.find((o) => o.layer === 'cdn')?.verdict).toBe('HIT')
  })
  it('deux CDN en cascade : chaque verdict est conservé (Cloudflare DYNAMIC + Vercel HIT)', () => {
    const l = classifyResponse({ 'cf-cache-status': 'DYNAMIC', 'x-vercel-cache': 'HIT', age: '50793' }, 200, false).filter((o) => o.layer === 'cdn')
    expect(l.map((o) => o.verdict)).toEqual(['DYNAMIC', 'HIT'])
  })
  it('Age > 0 sans verdict explicite : HIT d’un cache partagé', () => {
    const l = classifyResponse({ age: '42' }, 200, false)
    expect(l.find((o) => o.layer === 'cdn')).toMatchObject({ verdict: 'HIT' })
  })
  it('Redis : en-tête applicatif', () => {
    const l = classifyResponse({ 'x-redis-cache': 'HIT' }, 200, false)
    expect(l.find((o) => o.layer === 'app')?.verdict).toBe('HIT')
  })
  it('304 sur requête conditionnelle : REVALIDATED', () => {
    const l = classifyResponse({ etag: '"abc"' }, 304, true)
    expect(l.find((o) => o.layer === 'static')?.verdict).toBe('REVALIDATED')
  })
  it('no-store : BYPASS', () => {
    expect(classifyResponse({ 'cache-control': 'no-store' }, 200, false)[0].verdict).toBe('BYPASS')
  })
  it('fichier statique immuable : règle de fraîcheur, sans verdict', () => {
    const o = classifyResponse({ 'cache-control': 'public, max-age=31536000, immutable' }, 200, false)[0]
    expect(o.layer).toBe('static')
    expect(o.verdict).toBeNull()
    expect(o.evidence).toContain('immutable')
  })
})

describe('buildAdvice', () => {
  it('propose un en-tête pour Nginx et pour Redis quand rien n’est visible', () => {
    const a = buildAdvice([])
    expect(a).toHaveLength(2)
    expect(a[0]).toContain('X-Cache-Status')
    expect(a[1]).toContain('Redis')
  })
  it('aucun conseil quand tout est observable', () => {
    const a = buildAdvice([
      { layer: 'nginx', verdict: 'HIT', evidence: 'x' },
      { layer: 'app', verdict: 'MISS', evidence: 'y' }
    ])
    expect(a).toEqual([])
  })
})

describe('findStaticAsset', () => {
  it('trouve un script de la même origine et ignore les tiers', () => {
    const html = '<script src="https://cdn.autre.com/x.js"></script><link href="/assets/app.css?v=1"><script src="/assets/app.js">'
    expect(findStaticAsset(html, 'https://site.test/page')).toBe('https://site.test/assets/app.css')
  })
  it('null sans ressource', () => {
    expect(findStaticAsset('<p>rien</p>', 'https://site.test/')).toBeNull()
  })
})

describe('staticObservation (logique par code de statut)', () => {
  const css = { 'cache-control': 'max-age=2592000', etag: '"a"' }
  const html = { 'cache-control': 'public, max-age=0, must-revalidate', etag: '"b"' }
  it('fichier à longue fraîcheur : MISS puis HIT puis REVALIDATED', () => {
    expect(staticObservation('first', css, 200, css)?.verdict).toBe('MISS')
    expect(staticObservation('repeat', css, 200, css)?.verdict).toBe('HIT')
    expect(staticObservation('conditional', css, 304, css)?.verdict).toBe('REVALIDATED')
  })
  it('max-age=0 + must-revalidate : MISS puis EXPIRED à chaque accès', () => {
    expect(staticObservation('first', html, 200, html)?.verdict).toBe('MISS')
    expect(staticObservation('repeat', html, 200, html)?.verdict).toBe('EXPIRED')
  })
  it('conditionnelle qui renvoie 200 : le contenu a changé (MISS)', () => {
    expect(staticObservation('conditional', css, 200, css)?.verdict).toBe('MISS')
  })
  it('erreurs 4xx / 5xx : jamais conservées (BYPASS)', () => {
    expect(staticObservation('first', {}, 404, {})?.verdict).toBe('BYPASS')
    expect(staticObservation('repeat', {}, 503, {})?.verdict).toBe('BYPASS')
  })
  it('redirection 301 : MISS avec la destination', () => {
    expect(staticObservation('first', { location: '/x' }, 301, {})?.evidence).toContain('/x')
  })
  it('no-store : BYPASS', () => {
    expect(staticObservation('repeat', {}, 200, { 'cache-control': 'no-store' })?.verdict).toBe('BYPASS')
  })
  it('sans durée ni validateur : MISS au 2e accès', () => {
    expect(staticObservation('repeat', {}, 200, {})?.verdict).toBe('MISS')
  })
})

describe('freshnessLifetime', () => {
  it('max-age moins Age', () => {
    expect(freshnessLifetime({ 'cache-control': 'max-age=100', age: '30' })).toBe(70)
  })
  it('no-cache et max-age=0 : 0 ; absent : null', () => {
    expect(freshnessLifetime({ 'cache-control': 'no-cache' })).toBe(0)
    expect(freshnessLifetime({ 'cache-control': 'max-age=0' })).toBe(0)
    expect(freshnessLifetime({})).toBeNull()
  })
})
