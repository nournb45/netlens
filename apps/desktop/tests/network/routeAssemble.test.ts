import { describe, expect, it } from 'vitest'
import { buildRouteSteps, detectIntermediaries, type DnsObservation, type HopPayload, type RouteInput } from '@main/network/routeAssemble'
import type { HopOutcome, RedirectChain } from '@main/network/redirects'

const dnsObs = (host: string, over: Partial<DnsObservation> = {}): DnsObservation => ({
  host,
  literal: false,
  fromCache: false,
  server: 'system (DHCP)',
  ms: 12,
  ips: ['142.250.1.1'],
  ttl: 300,
  cnames: [],
  ...over
})

const hop = (url: string, status: number, location: string | null, payload: Partial<HopPayload> = {}): { url: string; outcome: HopOutcome<HopPayload> } => ({
  url,
  outcome: { status, location, durationMs: 20, payload: { headers: {}, bodyBytes: 1234, ...payload } }
})

const baseInput = (over: Partial<RouteInput>): RouteInput => ({
  inputUrl: 'http://google.com/',
  dns: [dnsObs('google.com'), dnsObs('www.google.com')],
  proxy: { mode: 'netlens', port: 8888, blacklisted: false },
  chain: { hops: [], stopReason: 'final' },
  totalMs: 150,
  ...over
})

describe('detectIntermediaries', () => {
  it('reconnaît Cloudflare par cf-ray', () => {
    const r = detectIntermediaries({ 'CF-RAY': '8a1b-CDG', server: 'cloudflare' })
    expect(r.map((x) => x.name)).toContain('Cloudflare')
    expect(r[0].kind).toBe('cdn')
  })
  it('reconnaît le reverse proxy Nginx du lab (X-Cache-Status + X-Served-By)', () => {
    const r = detectIntermediaries({ 'x-cache-status': 'HIT', 'x-served-by': 'apache1' })
    expect(r.map((x) => x.name).join(' ')).toMatch(/Nginx/)
    expect(r.map((x) => x.name).join(' ')).toMatch(/load balancer/)
  })
  it('renvoie une liste vide sans indice', () => {
    expect(detectIntermediaries({ server: 'Apache/2.4' })).toEqual([])
  })
})

describe('buildRouteSteps', () => {
  it('assemble le chemin http → https → www dans le bon ordre', () => {
    const chain: RedirectChain<HopPayload> = {
      stopReason: 'final',
      hops: [
        hop('http://google.com/', 301, 'https://google.com/'),
        hop('https://google.com/', 301, 'https://www.google.com/'),
        hop('https://www.google.com/', 200, null, {
          headers: { server: 'gws', 'content-type': 'text/html' },
          remoteAddress: '142.250.1.1',
          tls: { protocol: 'TLSv1.3', cipher: 'TLS_AES_256', subject: 'www.google.com', issuer: 'WR2', validFrom: '', validTo: 'Jan 2027', authorized: true }
        })
      ]
    }
    const steps = buildRouteSteps(baseInput({ chain }))
    const kinds = steps.map((s) => s.kind)
    expect(kinds[0]).toBe('client')
    expect(kinds.indexOf('dns')).toBeLessThan(kinds.indexOf('proxy'))
    expect(kinds.filter((k) => k === 'redirect')).toHaveLength(2)
    expect(kinds[kinds.length - 1]).toBe('response')
    expect(kinds).toContain('tls')
    expect(kinds).toContain('origin')
    // la 1re redirection est un upgrade HTTPS, expliqué comme tel
    const firstRedirect = steps.find((s) => s.kind === 'redirect')
    expect(firstRedirect?.explanation).toMatch(/HTTPS/)
  })

  it('une résolution servie par le cache DNS ne produit qu\'une étape « dns-cache »', () => {
    const chain: RedirectChain<HopPayload> = { stopReason: 'final', hops: [hop('http://google.com/', 200, null)] }
    const steps = buildRouteSteps(baseInput({ chain, dns: [dnsObs('google.com', { fromCache: true })] }))
    expect(steps.filter((s) => s.kind === 'dns-cache')).toHaveLength(1)
    expect(steps.filter((s) => s.kind === 'dns')).toHaveLength(0)
    expect(steps.find((s) => s.kind === 'dns-cache')?.explanation).toMatch(/HIT/)
  })

  it('un cache DNS manquant produit MISS puis l\'étape serveur DNS avec la chaîne CNAME', () => {
    const chain: RedirectChain<HopPayload> = { stopReason: 'final', hops: [hop('http://www.github.com/', 200, null)] }
    const steps = buildRouteSteps(baseInput({ chain, dns: [dnsObs('www.github.com', { cnames: ['github.com'] })] }))
    const dns = steps.find((s) => s.kind === 'dns')
    expect(dns?.details.find((d) => d.label === 'Chaîne CNAME')?.value).toBe('www.github.com → github.com')
    expect(steps.find((s) => s.kind === 'dns-cache')?.explanation).toMatch(/MISS/)
  })

  it('marque le HTTPS comme non observable côté proxy (tunnel CONNECT)', () => {
    const chain: RedirectChain<HopPayload> = { stopReason: 'final', hops: [hop('https://example.com/', 200, null)] }
    const steps = buildRouteSteps(baseInput({ inputUrl: 'https://example.com/', chain, dns: [dnsObs('example.com')] }))
    const proxy = steps.find((s) => s.kind === 'proxy')
    expect(proxy?.status).toBe('unobservable')
    expect(proxy?.explanation).toMatch(/CONNECT/)
  })

  it('s\'arrête au proxy quand le domaine est dans la liste noire', () => {
    const steps = buildRouteSteps(baseInput({ proxy: { mode: 'netlens', port: 8888, blacklisted: true } }))
    expect(steps.map((s) => s.kind)).toEqual(['client', 'proxy'])
    expect(steps[1].status).toBe('warning')
    expect(steps[1].title).toMatch(/BLOQUÉ/)
  })

  it('signale une boucle de redirections', () => {
    const chain: RedirectChain<HopPayload> = {
      stopReason: 'loop',
      detail: 'Boucle',
      hops: [hop('http://a.lab/', 302, 'http://b.lab/'), hop('http://b.lab/', 302, 'http://a.lab/')]
    }
    const steps = buildRouteSteps(baseInput({ chain, dns: [dnsObs('a.lab'), dnsObs('b.lab')] }))
    const stop = steps[steps.length - 1]
    expect(stop.status).toBe('error')
    expect(stop.title).toMatch(/Boucle/)
  })

  it('rapporte un échec de connexion comme étape en erreur', () => {
    const chain: RedirectChain<HopPayload> = {
      stopReason: 'error',
      detail: 'ECONNREFUSED',
      hops: [{ url: 'http://down.lab/', outcome: { status: 0, location: null, durationMs: 3, error: 'ECONNREFUSED', payload: { headers: {}, bodyBytes: 0 } } }]
    }
    const steps = buildRouteSteps(baseInput({ chain, dns: [dnsObs('down.lab')] }))
    expect(steps[steps.length - 1].status).toBe('error')
    expect(steps[steps.length - 1].explanation).toContain('ECONNREFUSED')
  })

  it('détecte le reverse proxy du lab et le serveur d\'origine', () => {
    const chain: RedirectChain<HopPayload> = {
      stopReason: 'final',
      hops: [hop('http://nginx.lab:8082/apache/', 200, null, { headers: { server: 'Apache/2.4', 'x-served-by': 'apache1', 'x-cache-status': 'MISS' }, remoteAddress: '127.0.0.1' })]
    }
    const steps = buildRouteSteps(baseInput({ inputUrl: 'http://nginx.lab:8082/apache/', chain, dns: [dnsObs('nginx.lab', { ips: ['127.0.0.1'] })] }))
    expect(steps.filter((s) => s.kind === 'intermediary').length).toBeGreaterThanOrEqual(2)
    expect(steps.find((s) => s.kind === 'origin')?.title).toContain('Apache/2.4')
  })
})
