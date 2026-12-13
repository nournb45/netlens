import { describe, expect, it } from 'vitest'
import { formatCaa, formatSoa } from '@main/dns/resolver'
import { isValidDnsTarget } from '@main/dns/target'

describe('formatage des enregistrements DNS', () => {
  it('SOA : serveur primaire, admin, série et délais', () => {
    const v = formatSoa({ nsname: 'ns1.example.com', hostmaster: 'admin.example.com', serial: 2024010101, refresh: 7200, retry: 3600, expire: 1209600, minttl: 300 })
    expect(v).toContain('ns1.example.com')
    expect(v).toContain('admin.example.com')
    expect(v).toContain('série=2024010101')
    expect(v).toContain('minttl=300s')
  })

  it('CAA : drapeau, balise et autorité', () => {
    expect(formatCaa({ critical: 0, issue: 'letsencrypt.org' })).toBe('0 issue "letsencrypt.org"')
    expect(formatCaa({ critical: 128, issuewild: 'digicert.com' })).toBe('128 issuewild "digicert.com"')
    expect(formatCaa({ critical: 0, iodef: 'mailto:sec@example.com' })).toBe('0 iodef "mailto:sec@example.com"')
  })
})

describe('isValidDnsTarget', () => {
  it('accepte noms de domaine et adresses IP', () => {
    for (const t of ['example.com', 'apache.lab', 'sub.domain.example.org', '_dmarc.google.com', '8.8.8.8', '2001:4860:4860::8888']) {
      expect(isValidDnsTarget(t), t).toBe(true)
    }
  })
  it('refuse les entrées invalides ou dangereuses', () => {
    for (const t of ['', 'a b.com', 'exa$mple.com', '-bad.com', 'x;rm -rf /', 'http://example.com', 'a'.repeat(300) + '.com']) {
      expect(isValidDnsTarget(t), t).toBe(false)
    }
  })
})
