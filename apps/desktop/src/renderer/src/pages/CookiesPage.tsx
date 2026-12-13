import { useEffect, useState } from 'react'
import { Plus, Trash2, Cookie, ShoppingBag } from 'lucide-react'
import type { CookieEntry } from '@shared/types'
import { Panel } from '@renderer/components/ui/Panel'
import { Badge } from '@renderer/components/ui/Badge'
import { Button } from '@renderer/components/ui/Button'
import { ExplainTag } from '@renderer/components/ui/ExplainTag'
import { PageHeader, TryBar } from '@renderer/components/ui/PageHeader'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { openInTab } from '@renderer/lib/openInTab'
import { useAppStore } from '@renderer/store/useAppStore'
import { useActiveSite } from '@renderer/lib/useActiveSite'
import { sameSite } from '@renderer/lib/site'

export function CookiesPage(): JSX.Element {
  const [allCookies, setCookies] = useState<CookieEntry[]>([])
  const { site, following } = useActiveSite()
  const [showAll, setShowAll] = useState(false)
  const siteFilter = following && site && !showAll ? site : null
  const cookies = siteFilter ? allCookies.filter((c) => sameSite(c.domain, siteFilter.host)) : allCookies
  const settings = useAppStore((s) => s.settings)
  const setSettings = useAppStore((s) => s.setSettings)

  async function refresh(): Promise<void> {
    setCookies(await window.api.cookies.list())
  }
  useEffect(() => {
    void refresh()
    const id = setInterval(refresh, 3000)
    return () => clearInterval(id)
  }, [])

  async function remove(id: number): Promise<void> {
    await window.api.cookies.delete(id)
    await refresh()
  }
  async function clearDomain(domain: string): Promise<void> {
    await window.api.cookies.clearDomain(domain)
    await refresh()
  }
  async function addCookie(): Promise<void> {
    await window.api.cookies.upsert({ domain: 'exemple.lab', name: 'nouveau_cookie', value: 'valeur' })
    await refresh()
  }

  async function toggleBlockThirdParty(): Promise<void> {
    if (!settings) return
    const updated = await window.api.proxy.setSettings({ blockThirdPartyCookies: !settings.proxy.blockThirdPartyCookies })
    setSettings({ ...settings, proxy: updated })
  }

  const byDomain = cookies.reduce<Record<string, CookieEntry[]>>((acc, c) => {
    ;(acc[c.domain] ??= []).push(c)
    return acc
  }, {})

  return (
    <div className="nl-page space-y-5">
      <PageHeader
        icon={Cookie}
        title="Cookies — la mémoire du site"
        subtitle="Un cookie est un petit texte que le serveur te confie (en-tête Set-Cookie) et que ton navigateur lui renvoie à chaque visite : c'est ainsi qu'un site te reconnaît, garde ton panier ou te suit d'un site à l'autre."
        actions={
          <>
            <ExplainTag topic="cookies" />
            <ExplainTag topic="cookieAttributes" />
          </>
        }
      />

      <TryBar label="Obtenir des cookies">
        <Button size="sm" variant="primary" icon={<ShoppingBag size={13} />} onClick={() => void openInTab('http://shop.lab:8083/', { inspector: true })}>
          Ouvrir la boutique shop.lab
        </Button>
        <span className="text-xs text-text-subtle">
          Clique sur « Se connecter » puis « Ajouter un article » : reviens ici, un cookie <code>session</code> (HttpOnly) et un cookie <code>cart_id</code> sont apparus.
        </span>
      </TryBar>

      <Panel title="Protection de la vie privée">
        <div className="flex items-center justify-between p-4">
          <div>
            <p className="text-sm font-medium">Bloquer les cookies tiers (third-party)</p>
            <p className="text-xs text-text-muted">
              Le proxy NetLens supprime les en-têtes Set-Cookie provenant d'un domaine différent de celui de la
              page active.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ExplainTag topic="thirdPartyCookies" />
            <button
              onClick={() => void toggleBlockThirdParty()}
              className={`h-6 w-11 rounded-full transition-colors ${settings?.proxy.blockThirdPartyCookies ? 'bg-accent' : 'bg-border'}`}
            >
              <span
                className={`block h-5 w-5 translate-y-0.5 rounded-full bg-white transition-transform ${
                  settings?.proxy.blockThirdPartyCookies ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>
      </Panel>

      <Panel
        title={siteFilter ? `Cookies de ${siteFilter.host} (${cookies.length})` : `Cookies stockés (${cookies.length})`}
        actions={
          <div className="flex items-center gap-2">
            {following && site && (
              <Button size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Filtrer sur le site' : `Tout afficher (${allCookies.length})`}
              </Button>
            )}
            <Button size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => void addCookie()}>
              Ajouter manuellement
            </Button>
          </div>
        }
      >
        {Object.entries(byDomain).map(([domain, list]) => (
          <div key={domain} className="border-b border-border last:border-b-0">
            <div className="flex items-center justify-between bg-bg-elevated/40 px-4 py-1.5">
              <span className="font-mono text-xs text-text-muted">{domain}</span>
              <button onClick={() => void clearDomain(domain)} className="text-text-subtle hover:text-danger">
                <Trash2 size={12} />
              </button>
            </div>
            <table className="w-full text-left text-[11px]">
              <tbody className="font-mono">
                {list.map((c) => (
                  <tr key={c.id} className="border-t border-border/40">
                    <td className="px-4 py-1.5">{c.name}</td>
                    <td className="max-w-[180px] truncate px-2 py-1.5 text-text-muted">{c.value}</td>
                    <td className="px-2 py-1.5">{c.path}</td>
                    <td className="px-2 py-1.5">
                      {c.httpOnly && <Badge tone="secondary">HttpOnly</Badge>}
                    </td>
                    <td className="px-2 py-1.5">{c.secure && <Badge tone="success">Secure</Badge>}</td>
                    <td className="px-2 py-1.5">
                      <Badge tone="neutral">{c.sameSite}</Badge>
                    </td>
                    <td className="px-2 py-1.5">{c.isThirdParty && <Badge tone="warning">3rd-party</Badge>}</td>
                    <td className="px-2 py-1.5 text-text-subtle">
                      {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('fr-FR') : 'session'}
                    </td>
                    <td className="px-2 py-1.5">
                      <button onClick={() => void remove(c.id)} className="text-text-subtle hover:text-danger">
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {cookies.length === 0 && (
          <EmptyState
            icon={Cookie}
            title={siteFilter ? `Aucun cookie pour ${siteFilter.host}` : "Aucun cookie pour l'instant"}
            description={siteFilter?.isHttps ? `${siteFilter.host} est en HTTPS : ses en-têtes (dont Set-Cookie) sont chiffrés dans le tunnel, NetLens ne peut donc pas les voir. Les cookies se démontrent sur la boutique HTTP du lab.` : `NetLens ne voit que les cookies posés par des sites en HTTP clair (pas HTTPS, dont les en-têtes sont chiffrés). La boutique du lab en pose deux, avec des protections différentes.`}
          >
            <Button size="sm" variant="primary" onClick={() => void openInTab('http://shop.lab:8083/', { inspector: true })}>
              Ouvrir shop.lab
            </Button>
          </EmptyState>
        )}
      </Panel>
    </div>
  )
}
