import { useEffect, useState } from 'react'
import { Search, Trash2, Plus, Globe2, Zap, Timer, Layers } from 'lucide-react'
import type { DnsFullReport as FullReport, DnsCacheStats, DnsLookupResult, DnsRecordType, DnsServerOption, HostsOverrideEntry } from '@shared/types'
import { Panel, StatTile } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { ExplainTag } from '@renderer/components/ui/ExplainTag'
import { PageHeader, TryBar } from '@renderer/components/ui/PageHeader'
import { useAppStore } from '@renderer/store/useAppStore'
import { useActiveSite } from '@renderer/lib/useActiveSite'
import { DnsFullReport } from '@renderer/components/dns/DnsFullReport'

const RECORD_TYPES: DnsRecordType[] = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT']
const SERVERS: { id: DnsServerOption; label: string }[] = [
  { id: 'system', label: 'Système (DHCP)' },
  { id: 'google', label: 'Google — 8.8.8.8' },
  { id: 'cloudflare', label: 'Cloudflare — 1.1.1.1' },
  { id: 'lab', label: 'Lab Docker — 127.0.0.1' }
]

export function DnsPage(): JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const setSettings = useAppStore((s) => s.setSettings)
  const [hostname, setHostname] = useState('apache.lab')
  const [type, setType] = useState<DnsRecordType>('A')
  const [result, setResult] = useState<DnsLookupResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [cacheStats, setCacheStats] = useState<DnsCacheStats | null>(null)
  const [hosts, setHosts] = useState<HostsOverrideEntry[]>([])
  const { site, following } = useActiveSite()
  const [siteReport, setSiteReport] = useState<FullReport | null>(null)
  const followedHost = following && site ? site.host : null

  // Suivi automatique : à chaque changement de site (y compris après redirection),
  // on pré-remplit le champ et on interroge tous les types d'enregistrements.
  useEffect(() => {
    if (!followedHost) {
      setSiteReport(null)
      return
    }
    setHostname(followedHost)
    let cancelled = false
    void window.api.dns.lookupAll(followedHost).then((r) => {
      if (!cancelled) setSiteReport(r)
    })
    return () => {
      cancelled = true
    }
  }, [followedHost])

  async function refreshCache(): Promise<void> {
    setCacheStats(await window.api.dns.cacheStats())
  }

  useEffect(() => {
    void refreshCache()
    void window.api.dns.hostsList().then(setHosts)
    const id = setInterval(refreshCache, 1000)
    return () => clearInterval(id)
  }, [])

  async function runLookup(): Promise<void> {
    setLoading(true)
    try {
      const r = await window.api.dns.lookup(hostname.trim(), type)
      setResult(r)
      await refreshCache()
    } finally {
      setLoading(false)
    }
  }

  async function changeServer(server: DnsServerOption): Promise<void> {
    await window.api.dns.setServer(server)
    if (settings) setSettings({ ...settings, dnsServer: server })
  }

  async function clearCache(): Promise<void> {
    await window.api.dns.cacheClear()
    await refreshCache()
  }

  function updateHostRow(i: number, patch: Partial<HostsOverrideEntry>): void {
    setHosts((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  }
  async function saveHosts(): Promise<void> {
    await window.api.dns.hostsSave(hosts)
  }

  return (
    <div className="nl-page space-y-5">
      <PageHeader
        icon={Globe2}
        title="DNS — de nom à adresse IP"
        subtitle="Avant de contacter un site, le navigateur doit traduire son nom (apache.lab) en adresse IP. Ici tu interroges un serveur DNS toi-même et tu vois le cache (TTL) à l'œuvre."
        actions={<ExplainTag topic="dns" />}
      />

      <TryBar label="Essayer en 1 clic">
        {[
          ['apache.lab', 'Domaine du lab'],
          ['nginx.lab', 'Domaine du lab'],
          ['example.com', 'Vrai domaine']
        ].map(([h, d]) => (
          <button
            key={h}
            onClick={() => {
              setHostname(h)
              setType('A')
              void window.api.dns.lookup(h, 'A').then((r) => {
                setResult(r)
                void refreshCache()
              })
            }}
            className="nl-focus-ring rounded-md border border-border bg-bg-surface px-3 py-1.5 text-xs font-medium hover:border-accent"
          >
            <span className="font-mono">{h}</span> <span className="text-text-subtle">· {d}</span>
          </button>
        ))}
        <span className="text-xs text-text-subtle">Clique deux fois sur le même : la 2<sup>e</sup> réponse vient du cache.</span>
      </TryBar>

      {followedHost && (
        <Panel title={`DNS de ${followedHost} (tous les types)`}>
          <div className="p-4">
            {siteReport ? <DnsFullReport report={siteReport} /> : <p className="text-xs text-text-muted">Analyse en cours…</p>}
          </div>
        </Panel>
      )}

      <Panel title="Quel serveur DNS interroger ?">
        <p className="px-4 pt-3 text-xs text-text-muted">
          Les noms en <code className="text-accent-secondary">.lab</code> n'existent que dans le DNS du lab Docker : NetLens les envoie
          automatiquement là-bas (« split DNS »), quel que soit ton choix ci-dessous.
        </p>
        <div className="flex flex-wrap gap-2 p-4">
          {SERVERS.map((s) => (
            <button
              key={s.id}
              onClick={() => void changeServer(s.id)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors
                ${settings?.dnsServer === s.id ? 'border-accent bg-accent/10 text-accent' : 'border-border text-text-muted hover:text-text'}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </Panel>

      <Panel
        title={
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Outil DNS Lookup</span>
          </div>
        }
      >
        <div className="flex gap-2 p-4">
          <input
            value={hostname}
            onChange={(e) => setHostname(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void runLookup()}
            placeholder="ex. apache.lab, example.com"
            className="h-9 flex-1 rounded-md border border-border bg-bg-elevated px-3 font-mono text-sm outline-none focus:border-accent"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as DnsRecordType)}
            className="h-9 rounded-md border border-border bg-bg-elevated px-2 font-mono text-sm"
          >
            {RECORD_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <Button variant="primary" icon={<Search size={14} />} onClick={() => void runLookup()} disabled={loading}>
            Résoudre
          </Button>
        </div>
        {result && (
          <div className="border-t border-border p-4">
            <div className="mb-3 flex gap-6 text-xs text-text-muted">
              <span>
                Serveur : <span className="font-mono text-text">{result.server}</span>
              </span>
              <span>
                Temps : <span className="font-mono text-text">{result.resolutionMs} ms</span>
              </span>
              <span className={result.fromCache ? 'text-accent-secondary' : 'text-warning'}>
                {result.fromCache ? 'Servi depuis le cache DNS' : 'Résolution réseau (miss)'}
              </span>
            </div>
            {result.error && <p className="text-xs text-danger">{result.error}</p>}
            <table className="w-full text-left text-xs">
              <thead className="text-text-subtle">
                <tr>
                  <th className="py-1">Type</th>
                  <th className="py-1">Valeur</th>
                  <th className="py-1">Priorité</th>
                  <th className="py-1">TTL</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {result.records.map((r, i) => (
                  <tr key={i} className="border-t border-border/60">
                    <td className="py-1.5">{r.type}</td>
                    <td className="py-1.5">{r.value}</td>
                    <td className="py-1.5">{r.priority ?? '—'}</td>
                    <td className="py-1.5">{r.ttl ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        title={
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Cache DNS (TTL)</span>
            <ExplainTag topic="dnsCache" />
          </div>
        }
        actions={
          <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => void clearCache()}>
            Vider le cache
          </Button>
        }
      >
        <div className="grid grid-cols-3 gap-3 p-4">
          <StatTile icon={Zap} label="Hits" hint="Réponses servies sans réseau" value={cacheStats?.hits ?? 0} tone="success" />
          <StatTile icon={Timer} label="Misses" hint="Vraies requêtes au serveur DNS" value={cacheStats?.misses ?? 0} tone="warning" />
          <StatTile icon={Layers} label="Entrées actives" hint="Noms encore valides (TTL)" value={cacheStats?.entries.length ?? 0} tone="accent" />
        </div>
        <div className="max-h-56 overflow-auto border-t border-border">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-bg-surface text-text-subtle">
              <tr>
                <th className="px-4 py-1.5">Hôte</th>
                <th className="px-4 py-1.5">Type</th>
                <th className="px-4 py-1.5">Compte à rebours TTL</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {(cacheStats?.entries ?? []).map((e) => (
                <tr key={`${e.hostname}-${e.type}`} className="border-t border-border/60">
                  <td className="px-4 py-1.5">{e.hostname}</td>
                  <td className="px-4 py-1.5">{e.type}</td>
                  <td className="px-4 py-1.5">{e.remainingTtlSeconds}s</td>
                </tr>
              ))}
              {(cacheStats?.entries ?? []).length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-center text-text-subtle">
                    Cache vide — naviguez vers un site ou lancez une résolution manuelle.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        title={
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Fichier hosts (local)</span>
            <ExplainTag topic="hostsFile" />
          </div>
        }
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => setHosts((h) => [...h, { hostname: '', ip: '127.0.0.1', enabled: true }])}>
              Ajouter
            </Button>
            <Button size="sm" variant="primary" onClick={() => void saveHosts()}>
              Enregistrer
            </Button>
          </div>
        }
      >
        <div className="space-y-2 p-4">
          {hosts.map((h, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={h.enabled}
                onChange={(e) => updateHostRow(i, { enabled: e.target.checked })}
              />
              <input
                value={h.hostname}
                onChange={(e) => updateHostRow(i, { hostname: e.target.value })}
                placeholder="domaine.lab"
                className="h-8 flex-1 rounded-md border border-border bg-bg-elevated px-2 font-mono text-xs"
              />
              <input
                value={h.ip}
                onChange={(e) => updateHostRow(i, { ip: e.target.value })}
                placeholder="127.0.0.1"
                className="h-8 w-40 rounded-md border border-border bg-bg-elevated px-2 font-mono text-xs"
              />
              <button onClick={() => setHosts((rows) => rows.filter((_, idx) => idx !== i))} className="text-text-subtle hover:text-danger">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {hosts.length === 0 && <p className="text-xs text-text-subtle">Aucune redirection locale configurée.</p>}
        </div>
      </Panel>
    </div>
  )
}
