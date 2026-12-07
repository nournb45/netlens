import { useState } from 'react'
import { ExternalLink, RefreshCw } from 'lucide-react'
import { Panel } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { Badge } from '@renderer/components/ui/Badge'
import { useAppStore } from '@renderer/store/useAppStore'

const SERVICES = [
  { name: 'Apache (lab)', url: 'http://localhost:8081/', desc: "VirtualHosts, mod_headers, mod_expires, Basic Auth" },
  { name: 'Nginx (statique + reverse proxy cache)', url: 'http://localhost:8082/', desc: "proxy_cache devant Apache, X-Cache-Status, load balancing" },
  { name: 'API démo (cookies)', url: 'http://localhost:8083/', desc: "pose des cookies de session et de panier" }
]

type Status = 'unknown' | 'checking' | 'up' | 'down'

export function LabPage(): JSX.Element {
  const [status, setStatus] = useState<Record<string, Status>>({})

  async function checkAll(): Promise<void> {
    for (const s of SERVICES) {
      setStatus((prev) => ({ ...prev, [s.url]: 'checking' }))
      const res = await window.api.network.sendManual({ method: 'GET', url: s.url, headers: {}, body: '' })
      setStatus((prev) => ({ ...prev, [s.url]: res.status > 0 ? 'up' : 'down' }))
    }
  }

  async function openInTab(url: string): Promise<void> {
    const tab = await window.api.tabs.create(url)
    useAppStore.getState().upsertTab(tab)
    await window.api.tabs.activate(tab.id)
    useAppStore.getState().setActiveTabId(tab.id)
    useAppStore.getState().setSection('navigation')
  }

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Laboratoire Docker</h1>
        <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} onClick={() => void checkAll()}>
          Vérifier l'état
        </Button>
      </header>

      <Panel title="Démarrage">
        <div className="space-y-2 p-4 text-sm text-text-muted">
          <p>Depuis la racine du projet, un seul lancement démarre tout le laboratoire :</p>
          <pre className="rounded-md bg-bg-elevated p-3 font-mono text-xs text-text">npm run lab:up</pre>
          <p className="text-xs">(équivalent à <code className="text-accent-secondary">docker compose -f lab/docker-compose.yml up --build</code>)</p>
        </div>
      </Panel>

      <Panel title="Services">
        <div className="divide-y divide-border">
          {SERVICES.map((s) => (
            <div key={s.url} className="flex items-center justify-between gap-3 p-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{s.name}</span>
                  {status[s.url] === 'up' && <Badge tone="success">en ligne</Badge>}
                  {status[s.url] === 'down' && <Badge tone="danger">hors ligne</Badge>}
                  {status[s.url] === 'checking' && <Badge tone="neutral">vérification…</Badge>}
                </div>
                <p className="text-xs text-text-muted">{s.desc}</p>
                <p className="font-mono text-[11px] text-text-subtle">{s.url}</p>
              </div>
              <Button size="sm" icon={<ExternalLink size={13} />} onClick={() => void openInTab(s.url)}>
                Ouvrir
              </Button>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  )
}
