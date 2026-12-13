import { useRef, useState } from 'react'
import { Clock, MapPin, Route as RouteIcon, Timer, XCircle } from 'lucide-react'
import type { IpTrace, RouteStep, RouteStepKind, RouteStepStatus, RouteTrace } from '@shared/types'
import { Panel, StatTile } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { Badge } from '@renderer/components/ui/Badge'
import { TryBar } from '@renderer/components/ui/PageHeader'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { useActiveSite } from '@renderer/lib/useActiveSite'

const EXAMPLES: [string, string][] = [
  ['http://google.com', 'redirections HTTP → HTTPS → www'],
  ['https://example.com', 'CDN + TLS'],
  ['http://nginx.lab:8082/apache/', 'reverse proxy du lab'],
  ['http://shop.lab:8083/', 'site du lab']
]

const KIND_COLOR: Record<RouteStepKind, string> = {
  client: 'var(--accent)',
  'dns-cache': 'var(--accent-secondary)',
  dns: 'var(--accent-secondary)',
  proxy: 'var(--accent)',
  redirect: 'var(--warning)',
  intermediary: 'var(--warning)',
  tls: 'var(--success)',
  origin: 'var(--success)',
  response: 'var(--accent)'
}

const STATUS_LABEL: Record<RouteStepStatus, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  ok: { label: 'observé', tone: 'success' },
  warning: { label: 'à noter', tone: 'warning' },
  unobservable: { label: 'non observable', tone: 'neutral' },
  error: { label: 'échec', tone: 'danger' }
}

/** Schéma : une rangée de nœuds reliés par des flèches, fait de HTML + Tailwind (pas de bibliothèque de graphes). */
function RouteDiagram({ steps }: { steps: RouteStep[] }): JSX.Element {
  return (
    <div className="flex flex-wrap items-stretch gap-y-3 p-4">
      {steps.map((s, i) => {
        const dashed = s.status === 'unobservable'
        const color = s.status === 'error' ? 'var(--danger)' : s.status === 'warning' ? 'var(--warning)' : KIND_COLOR[s.kind]
        return (
          <div key={s.id} className="flex items-center">
            <a
              href={`#route-${s.id}`}
              className={`flex w-32 flex-col gap-1 rounded-lg border-2 bg-bg-elevated px-2.5 py-2 text-center transition-transform hover:-translate-y-0.5 ${
                dashed ? 'border-dashed opacity-70' : ''
              }`}
              style={{ borderColor: color }}
              title={s.explanation}
            >
              <span className="text-[11px] font-semibold leading-tight">{s.title}</span>
              <span className="font-mono text-[10px] text-text-muted">
                {s.durationMs !== null ? `${s.durationMs} ms` : dashed ? 'non observable' : '—'}
              </span>
            </a>
            {i < steps.length - 1 && (
              <svg width="26" height="14" viewBox="0 0 26 14" className="shrink-0 text-text-subtle" aria-hidden>
                <path d="M0 7h20M15 2l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </div>
        )
      })}
    </div>
  )
}

function isPrivate(ip: string): boolean {
  return /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
}

/** Outil C : chemin complet d'une URL, étape par étape, avec schéma et traceroute optionnel. */
export function RouteTool(): JSX.Element {
  const { site } = useActiveSite()
  const [input, setInput] = useState('http://google.com')
  const [loading, setLoading] = useState(false)
  const [trace, setTrace] = useState<RouteTrace | null>(null)
  const [ip, setIp] = useState<IpTrace | null>(null)
  const [ipLoading, setIpLoading] = useState(false)
  const requestId = useRef<string | null>(null)

  async function run(value: string = input): Promise<void> {
    let url = value.trim()
    if (!url) return
    // Un nom d'hôte seul est complété en https:// (comme le ferait la barre d'adresse).
    if (!/^[a-z]+:\/\//i.test(url)) url = `https://${url}`
    setInput(url)
    setLoading(true)
    setIp(null)
    try {
      setTrace(await window.api.route.trace(url))
    } catch (e) {
      setTrace({
        inputUrl: url,
        finalUrl: null,
        steps: [],
        hops: [],
        totalMs: 0,
        finalIp: null,
        error: e instanceof Error ? e.message : String(e)
      })
    } finally {
      setLoading(false)
    }
  }

  async function runIp(): Promise<void> {
    if (!trace?.finalIp) return
    const id = crypto.randomUUID()
    requestId.current = id
    setIpLoading(true)
    setIp(null)
    try {
      setIp(await window.api.route.traceIp(trace.finalIp, id))
    } catch (e) {
      setIp({ target: trace.finalIp, available: false, cancelled: false, hops: [], error: e instanceof Error ? e.message : String(e) })
    } finally {
      setIpLoading(false)
      requestId.current = null
    }
  }

  function cancelIp(): void {
    if (requestId.current) void window.api.route.cancelIp(requestId.current)
  }

  return (
    <div className="space-y-4">
      <TryBar label="Essayer en 1 clic">
        {EXAMPLES.map(([url, hint]) => (
          <button
            key={url}
            onClick={() => void run(url)}
            className="nl-focus-ring rounded-md border border-border bg-bg-surface px-3 py-1.5 text-xs hover:border-accent"
          >
            <span className="font-mono font-medium">{url}</span>
            <span className="ml-1.5 text-text-subtle">{hint}</span>
          </button>
        ))}
        {site && (
          <button
            onClick={() => void run(site.url)}
            className="nl-focus-ring rounded-md border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
          >
            Site actif : {site.host}
          </button>
        )}
      </TryBar>

      <Panel>
        <div className="flex flex-wrap gap-2 p-4">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void run()}
            placeholder="http://google.com ou example.com"
            className="h-9 min-w-[280px] flex-1 rounded-md border border-border bg-bg-elevated px-3 font-mono text-sm outline-none focus:border-accent"
          />
          <Button variant="primary" icon={<RouteIcon size={14} />} onClick={() => void run()} disabled={loading}>
            {loading ? 'Analyse…' : 'Tracer le chemin'}
          </Button>
        </div>
        <p className="px-4 pb-4 text-xs leading-relaxed text-text-muted">
          NetLens suit lui-même les redirections (10 maximum, boucles détectées) et note, pour chaque étape, ce qu'il a réellement observé :
          résolution DNS, redirections, intermédiaires (CDN, reverse proxy), TLS, serveur d'origine. Ce qu'un client ne peut pas voir est
          marqué « non observable ».
        </p>
      </Panel>

      {!trace && !loading && (
        <Panel>
          <EmptyState
            icon={MapPin}
            title="Aucun tracé pour l'instant"
            description="Entre une URL (ou clique sur un exemple) : tu obtiendras le schéma du trajet Navigateur → DNS → proxy → redirections → serveur → réponse, avec les vraies données de chaque étape."
          />
        </Panel>
      )}

      {trace?.error && (
        <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
          <b>Tracé impossible :</b> {trace.error}
        </div>
      )}

      {trace && trace.steps.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Durée totale" value={`${trace.totalMs} ms`} icon={Timer} tone="accent" />
            <StatTile label="Redirections" value={Math.max(0, trace.hops.length - 1)} icon={RouteIcon} />
            <StatTile label="Étapes" value={trace.steps.length} icon={Clock} />
            <StatTile label="IP finale" value={<span className="text-lg">{trace.finalIp ?? '—'}</span>} icon={MapPin} />
          </div>

          <Panel title="Schéma du trajet">
            <RouteDiagram steps={trace.steps} />
            <p className="px-4 pb-3 text-[11px] text-text-subtle">
              Trait plein = observé · pointillé = non observable depuis le client. Clique sur une étape pour aller à son détail.
            </p>
          </Panel>

          <Panel title="Détail de chaque étape">
            <ol className="divide-y divide-border">
              {trace.steps.map((s, i) => {
                const st = STATUS_LABEL[s.status]
                return (
                  <li key={s.id} id={`route-${s.id}`} className="flex gap-3 p-4">
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ background: KIND_COLOR[s.kind] }}
                    >
                      {i + 1}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-semibold">{s.title}</h4>
                        <Badge tone={st.tone}>{st.label}</Badge>
                        {s.durationMs !== null && <span className="font-mono text-xs text-text-muted">{s.durationMs} ms</span>}
                      </div>
                      <p className="text-xs leading-relaxed text-text-muted">{s.explanation}</p>
                      {s.details.length > 0 && (
                        <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 rounded-md bg-bg-elevated px-3 py-2 text-xs">
                          {s.details.map((d, j) => (
                            <div key={j} className="contents">
                              <dt className="text-text-subtle">{d.label}</dt>
                              <dd className="break-all font-mono">{d.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </Panel>

          <Panel
            title="Chemin IP (traceroute) — optionnel"
            actions={
              ipLoading ? (
                <Button size="sm" variant="danger" icon={<XCircle size={13} />} onClick={cancelIp}>
                  Annuler
                </Button>
              ) : (
                <Button size="sm" onClick={() => void runIp()} disabled={!trace.finalIp}>
                  Lancer le traceroute
                </Button>
              )
            }
          >
            <div className="space-y-3 p-4">
              <p className="text-xs leading-relaxed text-text-muted">
                Les sauts IP sont les routeurs traversés entre ta machine et {trace.finalIp ?? 'le serveur'}. Ils ne sont pas visibles en HTTP :
                on lance la commande système <span className="font-mono">traceroute -n -m 15</span> (15 sauts max), qui joue sur le TTL des
                paquets. Cela peut prendre jusqu'à une minute ; les « * » sont des routeurs qui ne répondent pas, ce qui est normal.
              </p>
              {ipLoading && <p className="text-xs text-accent">Traceroute en cours…</p>}
              {ip?.error && <p className="text-xs text-warning">{ip.error}</p>}
              {ip && !ip.available && !ip.error && (
                <p className="text-xs text-warning">La commande traceroute n'est pas disponible sur cette machine.</p>
              )}
              {ip?.cancelled && <p className="text-xs text-text-muted">Tracé annulé : résultats partiels ci-dessous.</p>}
              {ip && ip.hops.length > 0 && (
                <table className="w-full text-left text-xs">
                  <thead className="text-text-subtle">
                    <tr>
                      <th className="py-1 pr-3">Saut</th>
                      <th className="py-1 pr-3">Adresse</th>
                      <th className="py-1">Temps (ms)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ip.hops.map((h) => (
                      <tr key={h.ttl} className="border-t border-border/60">
                        <td className="py-1 pr-3 font-mono">{h.ttl}</td>
                        <td className="py-1 pr-3 font-mono">
                          {h.ip ?? <span className="text-text-subtle">* (pas de réponse)</span>}
                          {h.ip && isPrivate(h.ip) && <span className="ml-2 text-[11px] text-text-subtle">réseau local / privé</span>}
                        </td>
                        <td className="py-1 font-mono">{h.rttMs.length ? h.rttMs.map((r) => r.toFixed(1)).join(' · ') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Panel>
        </>
      )}
    </div>
  )
}
