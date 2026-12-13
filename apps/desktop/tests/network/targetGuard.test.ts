import { describe, expect, it } from 'vitest'
import { isPrivateAddress, validateHttpUrl, validateResolvedAddress } from '@main/network/targetGuard'

describe('validateHttpUrl', () => {
  it('accepte http et https', () => {
    expect(validateHttpUrl('http://nginx.lab:8082/apache/').ok).toBe(true)
    expect(validateHttpUrl('https://example.com').ok).toBe(true)
  })
  it('refuse les autres schémas', () => {
    for (const u of ['file:///etc/passwd', 'ftp://x.com', 'javascript:alert(1)', 'data:text/html,hi']) {
      expect(validateHttpUrl(u).ok).toBe(false)
    }
  })
  it('refuse une URL invalide', () => {
    expect(validateHttpUrl('pas une url').ok).toBe(false)
  })
  it('refuse les littéraux IP privés mais accepte la boucle locale', () => {
    expect(validateHttpUrl('http://192.168.1.1/').ok).toBe(false)
    expect(validateHttpUrl('http://10.0.0.5:8080/').ok).toBe(false)
    expect(validateHttpUrl('http://169.254.169.254/latest/meta-data').ok).toBe(false)
    expect(validateHttpUrl('http://127.0.0.1:8081/').ok).toBe(true)
    expect(validateHttpUrl('http://localhost:8081/').ok).toBe(true)
  })
})

describe('isPrivateAddress', () => {
  it('classe correctement les plages', () => {
    expect(isPrivateAddress('10.1.2.3')).toBe(true)
    expect(isPrivateAddress('172.16.0.1')).toBe(true)
    expect(isPrivateAddress('172.31.255.255')).toBe(true)
    expect(isPrivateAddress('172.32.0.1')).toBe(false)
    expect(isPrivateAddress('192.168.0.10')).toBe(true)
    expect(isPrivateAddress('100.64.0.1')).toBe(true)
    expect(isPrivateAddress('127.0.0.1')).toBe(false)
    expect(isPrivateAddress('8.8.8.8')).toBe(false)
    expect(isPrivateAddress('fd00::1')).toBe(true)
    expect(isPrivateAddress('::1')).toBe(false)
  })
})

describe('validateResolvedAddress', () => {
  it('refuse un nom public qui résout vers une IP interne (SSRF par DNS)', () => {
    expect(validateResolvedAddress('evil.example.com', '192.168.1.10').ok).toBe(false)
  })
  it('accepte shop.lab → 127.0.0.1 (lab Docker)', () => {
    expect(validateResolvedAddress('shop.lab', '127.0.0.1').ok).toBe(true)
  })
})
