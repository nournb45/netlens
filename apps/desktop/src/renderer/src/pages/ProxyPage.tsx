import { useEffect, useState } from 'react'
import { Plus, Trash2, Waypoints, Activity, HardDriveDownload, ShieldBan, Cable } from 'lucide-react'
import type { AppSettings, HeaderRule, ProxyMode, ProxyStats, SecurityAuditResult, ServerInfo } from '@shared/types'
import { Panel, StatTile } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { Badge } from '@renderer/components/ui/Badge'
import { ExplainTag } from '@renderer/components/ui/ExplainTag'
import { PageHeader } from '@renderer/components/ui/PageHeader'
import { useAppStore } from '@renderer/store/useAppStore'

const MODES: { id: ProxyMode; label: string; desc: string }[] = [
  { id: 'direct', label: 'Direct', desc: 'Aucun proxy — trafic non journalisé, pour comparaison' },
  { id: 'netlens', label: 'Proxy NetLens', desc: 'Tout le trafic passe par notre proxy local' },
  { id: 'upstream', label: 'Proxy amont', desc: 'NetLens relaie vers un autre proxy (ex. Nginx du lab)' }
]

const GRADE_TONE = { A: 'success', B: 'success', C: 'warning', D: 'warning', F: 'danger' } as const

export function ProxyPage(): JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const setSettings = useAppStore((s) => s.setSettings)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const [stats, setStats] = useState<ProxyStats | null>(null)
  const [newDomain, setNewDomain] = useState('')
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null)
  const [audit, setAudit] = useState<SecurityAuditResult | null>(null)

  useEffect(() => {
    async function poll(): Promise<void> {
      setStats(await window.api.proxy.stats())
    }
    void poll()
    const id = setInterval(poll, 2000)
    return () => clearInterval(id)
  }, [])

  // On relit l'analyse à chaque navigation (URL ou fin de chargement), pas seulement au changement d'onglet.
  const activeTab = useAppStore((s) => s.tabs.find((t) => t.id === s.activeTabId))
  const activeUrl = activeTab?.url
  const activeLoading = activeTab?.isLoading
  useEffect(() => {
    if (!activeTabId || activeLoading) return
    void window.api.analyzer.serverInfo(activeTabId).then(setServerInfo)
    void window.api.analyzer.securityAudit(activeTabId).then(setAudit)
  }, [activeTabId, activeUrl, activeLoading])

  async function patch(partial: Partial<AppSettings['proxy']>): Promise<void> {
    if (!settings) return
    const updated = await window.api.proxy.setSettings(partial)
    setSettings({ ...settings, proxy: updated })
  }

  async function addDomain(): Promise<void> {
    if (!newDomain.trim()) return
    await window.api.proxy.addBlacklist(newDomain.trim())
    const updated = await window.api.proxy.getSettings()
    if (settings) setSettings({ ...settings, proxy: updated })
    setNewDomain('')
  }
  async function removeDomain(domain: string): Promise<void> {
    await window.api.proxy.removeBlacklist(domain)
    const updated = await window.api.proxy.getSettings()
    if (settings) setSettings({ ...settings, proxy: updated })
  }

  async function addHeaderRule(): Promise<void> {
    const rule: Omit<HeaderRule, 'id'> = {
      action: 'set',
      target: 'request',
      headerName: 'User-Agent',
      headerValue: 'NetLens/0.1',
      enabled: true
    }
    await window.api.proxy.addHeaderRule(rule)
    const updated = await window.api.proxy.getSettings()
    if (settings) setSettings({ ...settings, proxy: updated })
  }
  async function removeHeaderRule(id: string): Promise<void> {
    await window.api.proxy.removeHeaderRule(id)
    const updated = await window.api.proxy.getSettings()
    if (settings) setSettings({ ...settings, proxy: updated })
  }

  if (!settings) return <></>

  return (
    <div className="nl-page space-y-5">
      <PageHeader
        icon={Waypoints}
        title="Proxy — l'intermédiaire"
        subtitle="Au lieu de parler directement aux sites, NetLens passe par un petit serveur local (le proxy, port 8888). Il voit tout ce qui passe : il peut journaliser, mettre en cache, ralentir, bloquer un domaine ou modifier des en-têtes."
        actions={<ExplainTag topic="proxy" />}
      />

      <div className="grid grid-cols-4 gap-3">
        <StatTile icon={Activity} label="Requêtes totales" hint="Passées par le proxy" value={stats?.totalRequests ?? 0} />
        <StatTile icon={HardDriveDownload} label="Octets transférés" value={stats ? `${Math.round(stats.totalBytes / 1024)} Ko` : '0'} tone="accent" />
        <StatTile icon={ShieldBan} label="Requêtes bloquées" hint="Par la liste noire" value={stats?.blockedRequests ?? 0} tone="warning" />
        <StatTile icon={Cable} label="Connexions actives" hint="Tunnels HTTPS ouverts" value={stats?.activeConnections ?? 0} tone="success" />
      </div>

      <Panel title="Mode du proxy">
        <div className="space-y-3 p-4">
          <div className="grid grid-cols-3 gap-2">
            {MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => void patch({ mode: m.id })}
                className={`rounded-md border p-3 text-left transition-colors
                  ${settings.proxy.mode === m.id ? 'border-accent bg-accent/10' : 'border-border hover:bg-bg-elevated'}`}
              >
                <div className="text-sm font-medium">{m.label}</div>
                <div className="mt-1 text-[11px] text-text-muted">{m.desc}</div>
              </button>
            ))}
          </div>
          {settings.proxy.mode === 'upstream' && (
            <input
              value={settings.proxy.upstreamUrl ?? ''}
              onChange={(e) => void patch({ upstreamUrl: e.target.value })}
              placeholder="http://localhost:8082 (ex. Nginx du lab)"
              className="h-8 w-full rounded-md border border-border bg-bg-elevated px-2 font-mono text-xs"
            />
          )}
          <p className="font-mono text-[11px] text-text-subtle">Port d'écoute local : {settings.proxy.port}</p>
        </div>
      </Panel>

      <Panel title="Simulation réseau">
        <ExplainTag topic="bandwidthThrottle" />
        <div className="space-y-4 p-4">
          <div>
            <label className="mb-1 block text-xs text-text-muted">
              Latence simulée : <span className="font-mono text-text">{settings.proxy.simulatedLatencyMs} ms</span>
            </label>
            <input
              type="range"
              min={0}
              max={2000}
              step={50}
              value={settings.proxy.simulatedLatencyMs}
              onChange={(e) => void patch({ simulatedLatencyMs: Number(e.target.value) })}
              className="w-full"
            />
          </div>
          <div className="flex gap-2">
            {[
              { label: 'Aucune limite', kbps: null },
              { label: '3G (~400 kbps)', kbps: 400 },
              { label: '4G (~4 Mbps)', kbps: 4000 },
              { label: 'Wi-Fi (~20 Mbps)', kbps: 20000 }
            ].map((p) => (
              <button
                key={p.label}
                onClick={() => void patch({ simulatedBandwidthKbps: p.kbps })}
                className={`rounded-md border px-3 py-1.5 text-xs
                  ${settings.proxy.simulatedBandwidthKbps === p.kbps ? 'border-accent bg-accent/10 text-accent' : 'border-border text-text-muted'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </Panel>

      <Panel
        title={
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Liste noire de domaines</span>
            <ExplainTag topic="blacklist" />
          </div>
        }
      >
        <div className="flex gap-2 p-4">
          <input
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void addDomain()}
            placeholder="ads.exemple.com"
            className="h-8 flex-1 rounded-md border border-border bg-bg-elevated px-2 font-mono text-xs"
          />
          <Button size="sm" variant="primary" icon={<Plus size={13} />} onClick={() => void addDomain()}>
            Bloquer
          </Button>
        </div>
        <div className="flex flex-wrap gap-2 px-4 pb-4">
          {settings.proxy.blacklist.map((d) => (
            <span key={d} className="flex items-center gap-1.5 rounded-sm border border-danger/30 bg-danger/10 px-2 py-1 font-mono text-[11px] text-danger">
              {d}
              <button onClick={() => void removeDomain(d)}>
                <Trash2 size={11} />
              </button>
            </span>
          ))}
        </div>
      </Panel>

      <Panel
        title="Règles de réécriture d'en-têtes"
        actions={
          <Button size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => void addHeaderRule()}>
            Ajouter une règle
          </Button>
        }
      >
        <table className="w-full text-left text-xs">
          <tbody className="font-mono">
            {settings.proxy.headerRules.map((r) => (
              <tr key={r.id} className="border-t border-border/60">
                <td className="px-4 py-2">{r.target === 'request' ? 'Requête' : 'Réponse'}</td>
                <td className="px-2 py-2">{r.action === 'set' ? 'Définir' : 'Supprimer'}</td>
                <td className="px-2 py-2">{r.headerName}</td>
                <td className="px-2 py-2">{r.headerValue}</td>
                <td className="px-2 py-2">
                  <button onClick={() => void removeHeaderRule(r.id)} className="text-text-subtle hover:text-danger">
                    <Trash2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
            {settings.proxy.headerRules.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-3 text-center text-text-subtle">
                  Aucune règle. Exemple d'usage : remplacer le User-Agent envoyé par le navigateur.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>

      <Panel
        title={
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              Analyse du serveur (onglet actif)
            </span>
            <ExplainTag topic="serverDetection" />
          </div>
        }
      >
        {!serverInfo && (
          <p className="p-4 text-xs text-text-subtle">
            {activeUrl?.startsWith('https:')
              ? "Site HTTPS : la connexion passe par un tunnel chiffré (CONNECT) que le proxy ne peut pas lire, donc pas d'analyse des en-têtes ici. Utilise Test manuel → Tracé de route pour en voir un aperçu."
              : 'Naviguez vers une page en HTTP (ex. lab Docker) pour obtenir une analyse du serveur.'}
          </p>
        )}
        {serverInfo && (
          <div className="grid grid-cols-2 gap-4 p-4">
            <div className="space-y-1 text-xs">
              <Row label="Logiciel" value={serverInfo.software ?? 'inconnu'} />
              <Row label="Version" value={serverInfo.version ?? '—'} />
              <Row label="Compression" value={serverInfo.compression ?? 'aucune'} />
              <Row label="Keep-Alive" value={serverInfo.keepAlive ? 'oui' : 'non'} />
              <Row label="Via" value={serverInfo.via ?? '—'} />
              <Row label="X-Cache" value={serverInfo.xCache ?? '—'} />
            </div>
            {audit && (
              <div>
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-xs text-text-muted">Note sécurité :</span>
                  <Badge tone={GRADE_TONE[audit.grade]}>{audit.grade}</Badge>
                  <ExplainTag topic="securityHeaders" />
                </div>
                <ul className="space-y-1 text-[11px]">
                  {audit.checks.map((c) => (
                    <li key={c.header} className="flex items-center gap-2">
                      <span className={c.ok ? 'text-success' : 'text-danger'}>{c.ok ? '✓' : '✗'}</span>
                      <span className="font-mono text-text-muted">{c.header}</span>
                    </li>
                  ))}
                </ul>
                <details className="mt-2">
                  <summary className="cursor-pointer text-[11px] text-accent-secondary">
                    Recommandations Apache / Nginx
                  </summary>
                  <pre className="mt-2 overflow-auto rounded-md bg-bg-elevated p-2 font-mono text-[10px]">
                    {audit.apacheSnippet}
                  </pre>
                  <pre className="mt-2 overflow-auto rounded-md bg-bg-elevated p-2 font-mono text-[10px]">
                    {audit.nginxSnippet}
                  </pre>
                </details>
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="flex justify-between border-b border-border/40 py-1">
      <span className="text-text-muted">{label}</span>
      <span className="font-mono text-text">{value}</span>
    </div>
  )
}
