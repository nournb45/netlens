import { describe, expect, it } from 'vitest'
import { classifyRedirect, followRedirects, MAX_HOPS, type HopOutcome } from '@main/network/redirects'

/** Fabrique une réponse simulée : une redirection ou une réponse finale. */
const redirect = (location: string, status = 301): HopOutcome<null> => ({ status, location, durationMs: 5, payload: null })
const final = (status = 200): HopOutcome<null> => ({ status, location: null, durationMs: 5, payload: null })

/** Faux « réseau » : table url → réponse. */
const fakeNet =
  (table: Record<string, HopOutcome<null>>) =>
  async (url: string): Promise<HopOutcome<null>> =>
    table[url] ?? { status: 0, location: null, durationMs: 0, error: `inconnu: ${url}`, payload: null }

describe('followRedirects', () => {
  it('suit une chaîne http → https → www jusqu\'à la réponse finale', async () => {
    const net = fakeNet({
      'http://google.com/': redirect('https://google.com/'),
      'https://google.com/': redirect('https://www.google.com/', 301),
      'https://www.google.com/': final()
    })
    const chain = await followRedirects('http://google.com/', net)
    expect(chain.stopReason).toBe('final')
    expect(chain.hops.map((h) => h.url)).toEqual(['http://google.com/', 'https://google.com/', 'https://www.google.com/'])
  })

  it('résout une Location relative par rapport à l\'URL courante', async () => {
    const net = fakeNet({
      'http://site.lab/a': redirect('/b/c', 302),
      'http://site.lab/b/c': final()
    })
    const chain = await followRedirects('http://site.lab/a', net)
    expect(chain.hops[1].url).toBe('http://site.lab/b/c')
    expect(chain.stopReason).toBe('final')
  })

  it('détecte une boucle A → B → A', async () => {
    const net = fakeNet({
      'http://a.lab/': redirect('http://b.lab/'),
      'http://b.lab/': redirect('http://a.lab/')
    })
    const chain = await followRedirects('http://a.lab/', net)
    expect(chain.stopReason).toBe('loop')
    expect(chain.hops).toHaveLength(2)
  })

  it('ignore le fragment #… pour détecter une boucle', async () => {
    const net = fakeNet({ 'http://a.lab/x': redirect('http://a.lab/x#top') })
    const chain = await followRedirects('http://a.lab/x', net)
    expect(chain.stopReason).toBe('loop')
  })

  it('s\'arrête après MAX_HOPS requêtes sur une chaîne interminable', async () => {
    const calls: string[] = []
    const net = async (url: string): Promise<HopOutcome<null>> => {
      calls.push(url)
      const n = Number(new URL(url).pathname.slice(1))
      return redirect(`http://x.lab/${n + 1}`)
    }
    const chain = await followRedirects('http://x.lab/0', net)
    expect(chain.stopReason).toBe('max-hops')
    expect(calls).toHaveLength(MAX_HOPS)
  })

  it('rapporte une erreur réseau sans continuer', async () => {
    const chain = await followRedirects('http://down.lab/', fakeNet({}))
    expect(chain.stopReason).toBe('error')
    expect(chain.hops).toHaveLength(1)
  })

  it('refuse une redirection que validateNext rejette (ex. schéma file:)', async () => {
    const net = fakeNet({ 'http://a.lab/': redirect('file:///etc/passwd') })
    const chain = await followRedirects('http://a.lab/', net, MAX_HOPS, (u) => (u.startsWith('file:') ? 'schéma refusé' : null))
    expect(chain.stopReason).toBe('invalid-location')
    expect(chain.detail).toContain('refusé')
  })

  it('ne suit pas un 3xx sans en-tête Location (ex. 304)', async () => {
    const chain = await followRedirects('http://a.lab/', fakeNet({ 'http://a.lab/': { status: 304, location: null, durationMs: 1, payload: null } }))
    expect(chain.stopReason).toBe('final')
  })
})

describe('classifyRedirect', () => {
  it('reconnaît les cas pédagogiques', () => {
    expect(classifyRedirect('http://a.com/', 'https://a.com/')).toBe('https-upgrade')
    expect(classifyRedirect('https://a.com/', 'https://www.a.com/')).toBe('www')
    expect(classifyRedirect('https://a.com/', 'https://b.com/')).toBe('host-change')
    expect(classifyRedirect('https://a.com/x', 'https://a.com/y')).toBe('path')
  })
})
