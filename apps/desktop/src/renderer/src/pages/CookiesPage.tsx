import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { CookieEntry } from '@shared/types'
import { Panel } from '@renderer/components/ui/Panel'
import { Badge } from '@renderer/components/ui/Badge'
import { Button } from '@renderer/components/ui/Button'
import { ExplainTag } from '@renderer/components/ui/ExplainTag'
import { useAppStore } from '@renderer/store/useAppStore'

export function CookiesPage(): JSX.Element {
  const [cookies, setCookies] = useState<CookieEntry[]>([])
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
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Gestionnaire de cookies</h1>
        <div className="flex items-center gap-2">
          <ExplainTag topic="cookies" />
          <ExplainTag topic="cookieAttributes" />
        </div>
      </header>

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
        title={`Cookies stockés (${cookies.length})`}
        actions={
          <Button size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => void addCookie()}>
            Ajouter manuellement
          </Button>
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
          <p className="p-4 text-xs text-text-subtle">
            Aucun cookie observé. Visitez l'API de démonstration du lab (pose un cookie de session et de panier).
          </p>
        )}
      </Panel>
    </div>
  )
}
