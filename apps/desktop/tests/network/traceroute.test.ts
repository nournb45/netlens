import { describe, expect, it } from 'vitest'
import { parseTracerouteOutput } from '@main/network/ipTrace'

describe('parseTracerouteOutput', () => {
  it('lit la sortie macOS/Linux (-n)', () => {
    const out = `traceroute to 8.8.8.8 (8.8.8.8), 15 hops max, 40 byte packets
 1  192.168.1.1  3.255 ms
 2  *
 3  10.20.30.1  12.5 ms
 4  8.8.8.8  20.1 ms
`
    const hops = parseTracerouteOutput(out)
    expect(hops).toHaveLength(4)
    expect(hops[0]).toEqual({ ttl: 1, ip: '192.168.1.1', rttMs: [3.255] })
    expect(hops[1]).toEqual({ ttl: 2, ip: null, rttMs: [] })
    expect(hops[3].ip).toBe('8.8.8.8')
  })

  it('lit plusieurs mesures par saut', () => {
    const hops = parseTracerouteOutput(' 5  72.14.1.1  10.1 ms  11.2 ms  9.9 ms')
    expect(hops[0].rttMs).toEqual([10.1, 11.2, 9.9])
  })

  it('lit la sortie Windows (tracert), « <1 ms » et délai dépassé', () => {
    const out = `Tracing route to google.com [142.250.1.1]
  1    <1 ms    <1 ms    <1 ms  192.168.1.1
  2     *        *        *     Request timed out.
  3    14 ms    13 ms    15 ms  81.2.3.4
`
    const hops = parseTracerouteOutput(out)
    expect(hops).toHaveLength(3)
    expect(hops[0]).toEqual({ ttl: 1, ip: '192.168.1.1', rttMs: [0.5, 0.5, 0.5] })
    expect(hops[1].ip).toBeNull()
    expect(hops[2].ip).toBe('81.2.3.4')
  })

  it('ignore les lignes d\'en-tête et la sortie vide', () => {
    expect(parseTracerouteOutput('')).toEqual([])
    expect(parseTracerouteOutput('traceroute to x (1.2.3.4), 15 hops max')).toEqual([])
  })
})
