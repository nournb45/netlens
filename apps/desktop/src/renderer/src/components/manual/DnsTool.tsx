import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import type { DnsFullReport as Report, DnsServerOption } from '@shared/types'
import { Panel } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { TryBar } from '@renderer/components/ui/PageHeader'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { DnsFullReport } from '@renderer/components/dns/DnsFullReport'
import { useAppStore } from '@renderer/store/useAppStore'
import { useActiveSite } from '@renderer/lib/useActiveSite'
import { Globe2 } from 'lucide-react'

const SERVERS: { id: DnsServerOption; label: string }[] = [
  { id: 'system', label: 'Système (DHCP)' },
  { id: 'google', label: 'Google — 8.8.8.8' },
  { id: 'cloudflare', label: 'Cloudflare — 1.1.1.1' },
  { id: 'lab', label: 'Lab Docker' }
]

const EXAMPLES: [string, string][] = [
  ['example.com', 'domaine simple'],
  ['gmail.com', 'beaucoup de MX'],
  ['www.github.com', 'alias CNAME'],
  ['apache.lab', 'domaine du lab'],
  ['8.8.8.8', 'résolution inverse (PTR)']
]

/** Outil A : tous les types d'enregistrements DNS d'un nom (ou la résolution inverse d'une IP). */
export function DnsTool(): JSX.Element {
  const settings = useAppStore((s) => s.settings)
  const setSettings = useAppStore((s) => s.setSettings)
  const { site } = useActiveSite()
  const [target, setTarget] = useState('example.com')
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(value: string = target): Promise<void> {
    const t = value.trim()
    if (!t) return
    setLoading(true)
    setError(null)
    try {
      setReport(await window.api.dns.lookupAll(t))
    } catch (e) {
      setReport(null)
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function changeServer(server: DnsServerOption): Promise<void> {
    await window.api.dns.setServer(server)
    if (settings) setSettings({ ...settings, dnsServer: server })
  }

  // Relance automatiquement quand on change de serveur, pour comparer sans recliquer.
  useEffect(() => {
    if (report) void run(report.target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.dnsServer])

  return (
    <div className="space-y-4">
      <TryBar label="Essayer">
        {EXAMPLES.map(([h, d]) => (
          <button
            key={h}
            onClick={() => {
              setTarget(h)
              void run(h)
            }}
            className="nl-focus-ring rounded-md border border-border bg-bg-surface px-3 py-1.5 text-xs font-medium hover:border-accent"
          >
            <span className="font-mono">{h}</span> <span className="text-text-subtle">· {d}</span>
          </button>
        ))}
        {site && (
          <button
            onClick={() => {
              setTarget(site.host)
              void run(site.host)
            }}
            className="nl-focus-ring rounded-md border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
          >
            Site actif : <span className="font-mono">{site.host}</span>
          </button>
        )}
      </TryBar>

      <Panel title="Interroger tous les types">
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap gap-2">
            <input
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void run()}
              placeholder="nom de domaine ou adresse IP"
              className="h-9 min-w-[260px] flex-1 rounded-md border border-border bg-bg-elevated px-3 font-mono text-sm outline-none focus:border-accent"
            />
            <Button variant="primary" icon={<Search size={14} />} onClick={() => void run()} disabled={loading}>
              {loading ? 'Analyse…' : 'Analyser'}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-subtle">Serveur DNS :</span>
            {SERVERS.map((s) => (
              <button
                key={s.id}
                onClick={() => void changeServer(s.id)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  settings?.dnsServer === s.id ? 'border-accent bg-accent/10 text-accent' : 'border-border text-text-muted hover:text-text'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-text-subtle">
            Les noms en <code className="text-accent-secondary">.lab</code> sont toujours envoyés au DNS du lab (split DNS). Changer de serveur relance l'analyse pour comparer.
          </p>
        </div>
      </Panel>

      {error && <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">{error}</div>}
      {report ? (
        <DnsFullReport report={report} />
      ) : (
        !error && (
          <Panel>
            <EmptyState
              icon={Globe2}
              title="Aucune analyse pour l'instant"
              description="Saisis un nom de domaine (ou une adresse IP) et clique sur Analyser : NetLens interroge A, AAAA, CNAME, MX, NS, TXT, SOA et CAA en une fois, et explique chaque réponse."
            />
          </Panel>
        )
      )}
    </div>
  )
}
