import { useState } from 'react'
import { Database, ScanSearch } from 'lucide-react'
import type { CacheLayerKind, CacheLayerObservation, CacheProbeResult, CacheVerdict } from '@shared/types'
import { Panel } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { Badge, statusTone } from '@renderer/components/ui/Badge'
import { TryBar } from '@renderer/components/ui/PageHeader'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { useActiveSite } from '@renderer/lib/useActiveSite'

const EXAMPLES: [string, string][] = [
  ['https://oliveconnect-gateway.onrender.com/', 'ton site (HTTPS)'],
  ['https://example.com/', 'CDN Cloudflare'],
  ['http://nginx.lab:8082/apache/', 'Nginx du lab'],
  ['http://shop.lab:8083/', 'sans cache']
]

const VERDICT: Record<CacheVerdict, { tone: 'success' | 'warning' | 'danger' | 'neutral' | 'accent' | 'secondary'; help: string }> = {
  HIT: { tone: 'success', help: "Servi depuis le cache : le serveur d'origine n'a pas été sollicité." },
  MISS: { tone: 'warning', help: "Pas de copie en cache : la réponse est venue de l'origine (et sera peut-être gardée pour la suite)." },
  EXPIRED: { tone: 'warning', help: "Une copie existait mais sa durée de vie était écoulée : elle est rechargée depuis l'origine." },
  REVALIDATED: { tone: 'secondary', help: "Copie périmée mais confirmée par l'origine (304 Not Modified) : seuls les en-têtes ont voyagé." },
  STALE: { tone: 'accent', help: "Copie périmée servie quand même (le cache se rafraîchit en arrière-plan)." },
  BYPASS: { tone: 'danger', help: 'Le cache a été volontairement contourné (no-store, cookie, règle de configuration).' },
  DYNAMIC: { tone: 'neutral', help: 'Contenu considéré comme dynamique : non mis en cache.' }
}

const LAYER: Record<CacheLayerKind, { name: string; what: string }> = {
  nginx: { name: 'Nginx (reverse proxy)', what: 'Cache du serveur frontal : proxy_cache. Verdict dans X-Cache-Status.' },
  cdn: { name: 'CDN / cache partagé', what: 'Cloudflare, CloudFront, Fastly… ou tout cache qui pose un en-tête Age.' },
  app: { name: 'Redis / cache applicatif', what: "Données gardées en mémoire par l'application. Invisible sauf si elle l'annonce dans un en-tête." },
  static: { name: 'Fichiers statiques / navigateur', what: 'Règles de fraîcheur (Cache-Control, ETag) qui décident si on peut réutiliser un fichier.' }
}
const LAYER_ORDER: CacheLayerKind[] = ['nginx', 'cdn', 'app', 'static']

function VerdictBadge({ o }: { o: CacheLayerObservation }): JSX.Element {
  return o.verdict ? <Badge tone={VERDICT[o.verdict].tone}>{o.verdict}</Badge> : <Badge tone="neutral">règles seulement</Badge>
}

/** Outil D : sonde du cache d'une URL — fonctionne aussi en HTTPS, où le panneau Réseau est aveugle. */
export function CacheProbeTool(): JSX.Element {
  const { site } = useActiveSite()
  const [input, setInput] = useState('https://oliveconnect-gateway.onrender.com/')
  const [loading, setLoading] = useState(false)
  const [res, setRes] = useState<CacheProbeResult | null>(null)

  async function run(value: string = input): Promise<void> {
    let url = value.trim()
    if (!url) return
    if (!/^[a-z]+:\/\//i.test(url)) url = `https://${url}`
    setInput(url)
    setLoading(true)
    try {
      setRes(await window.api.cache.probe(url))
    } catch (e) {
      setRes({ inputUrl: url, finalUrl: null, requests: [], staticUrl: null, detected: [], advice: [], error: e instanceof Error ? e.message : String(e) })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      <TryBar label="Essayer en 1 clic">
        {EXAMPLES.map(([u, hint]) => (
          <button key={u} onClick={() => void run(u)} className="nl-focus-ring rounded-md border border-border bg-bg-surface px-3 py-1.5 text-xs hover:border-accent">
            <span className="font-mono font-medium">{u.replace(/^https?:\/\//, '')}</span>
            <span className="ml-1.5 text-text-subtle">{hint}</span>
          </button>
        ))}
        {site && (
          <button onClick={() => void run(site.url)} className="nl-focus-ring rounded-md border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/20">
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
            className="h-9 min-w-[280px] flex-1 rounded-md border border-border bg-bg-elevated px-3 font-mono text-sm outline-none focus:border-accent"
          />
          <Button variant="primary" icon={<ScanSearch size={14} />} onClick={() => void run()} disabled={loading}>
            {loading ? 'Sondage…' : 'Sonder le cache'}
          </Button>
        </div>
        <p className="px-4 pb-4 text-xs leading-relaxed text-text-muted">
          Le panneau Réseau ne voit pas l'intérieur d'un site HTTPS (tunnel chiffré). Ici NetLens se comporte lui-même comme le client TLS : il demande la page deux fois, puis une 3e fois de façon
          <i> conditionnelle</i> (If-None-Match), et fait pareil sur un fichier statique de la page. Il lit ensuite les en-têtes de cache pour déduire <b>MISS</b>, <b>HIT</b>, <b>EXPIRED</b> ou <b>REVALIDATED</b>.
        </p>
      </Panel>

      {!res && !loading && (
        <Panel>
          <EmptyState icon={Database} title="Aucune sonde lancée" description="Entre l'adresse de ton site (Nginx, fichiers statiques, Redis…) : tu verras quelles couches de cache sont observables et lesquelles restent muettes." />
        </Panel>
      )}

      {res && <CacheProbeReport res={res} />}
    </div>
  )
}


/** Rapport d'une sonde : verdict par couche, conseils et détail des requêtes (réutilisé par la page Cache). */
export function CacheProbeReport({ res }: { res: CacheProbeResult }): JSX.Element {
  return (
    <>
      {res?.error && <div className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"><b>Sonde impossible :</b> {res.error}</div>}

      {res && res.requests.length > 0 && (
        <>
          <Panel title="Verdict par couche de cache">
            <div className="divide-y divide-border">
              {LAYER_ORDER.map((k) => {
                const found = res.detected.filter((d) => d.layer === k)
                return (
                  <div key={k} className="flex gap-3 p-4">
                    <div className="w-56 shrink-0">
                      <div className="text-sm font-semibold">{LAYER[k].name}</div>
                      <div className="mt-0.5 text-[11.5px] leading-snug text-text-subtle">{LAYER[k].what}</div>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      {found.length > 0 ? (
                        found.map((o) => (
                          <div key={o.evidence} className="space-y-0.5">
                            <div className="flex items-center gap-2"><VerdictBadge o={o} />{o.verdict && <span className="text-xs text-text-muted">{VERDICT[o.verdict].help}</span>}</div>
                            <div className="break-all font-mono text-[11px] text-text-subtle">{o.evidence}</div>
                          </div>
                        ))
                      ) : (
                        <div className="text-xs text-text-muted"><Badge tone="neutral">non observable</Badge> <span className="ml-1">Aucun en-tête ne trahit cette couche : elle existe peut-être, mais elle ne le dit pas.</span></div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </Panel>

          {res.advice.length > 0 && (
            <div className="rounded-lg border border-accent/30 bg-accent/5 p-4 text-xs leading-relaxed text-text-muted">
              <div className="mb-1.5 font-semibold text-text">Pour voir les couches muettes</div>
              <ul className="list-disc space-y-1 pl-5">{res.advice.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </div>
          )}

          <Panel title="Les requêtes envoyées">
            <div className="divide-y divide-border">
              {res.requests.map((r, i) => (
                <div key={i} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{r.label}</span>
                    <Badge tone={statusTone(r.status || null)}>{r.status || 'erreur'}</Badge>
                    <span className="font-mono text-xs text-text-muted">{r.durationMs} ms</span>
                    {r.ageSeconds !== null && <span className="font-mono text-xs text-text-subtle">age {r.ageSeconds}s</span>}
                    {r.conditional && <Badge tone="secondary">conditionnelle</Badge>}
                    {r.layers.filter((l) => l.verdict).map((l) => (
                      <span key={l.layer} className="inline-flex items-center gap-1 text-[11px] text-text-subtle">{LAYER[l.layer].name.split(' ')[0]} <VerdictBadge o={l} /></span>
                    ))}
                  </div>
                  <div className="truncate font-mono text-[11px] text-text-subtle" title={r.url}>{r.url}</div>
                  {r.error && <p className="text-xs text-danger">{r.error}</p>}
                  {r.headers.length > 0 && (
                    <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 rounded-md bg-bg-elevated px-3 py-2 text-[11px]">
                      {r.headers.map((h) => (
                        <div key={h.name} className="contents"><dt className="text-text-subtle">{h.name}</dt><dd className="break-all font-mono">{h.value}</dd></div>
                      ))}
                    </dl>
                  )}
                </div>
              ))}
            </div>
            <p className="px-4 pb-3 text-[11px] text-text-subtle">
              Lecture : 1er accès = MISS attendu · 2e accès = HIT si un cache a gardé la réponse · conditionnelle = 304 REVALIDATED si l'origine confirme. Un « EXPIRED » apparaît quand on retente après la fin de la durée de fraîcheur : relance la sonde plus tard.
            </p>
          </Panel>
        </>
      )}
    </>
  )
}

/** Classe du code de statut HTTP : ce qu'il signifie pour le cache. */
export function describeStatus(code: number): { label: string; tone: 'success' | 'secondary' | 'warning' | 'danger' | 'neutral' } {
  if (!code) return { label: 'échec', tone: 'neutral' }
  if (code === 304) return { label: 'non modifié', tone: 'secondary' }
  if (code < 300) return { label: 'succès', tone: 'success' }
  if (code < 400) return { label: 'redirection', tone: 'secondary' }
  if (code < 500) return { label: 'erreur client', tone: 'warning' }
  return { label: 'erreur serveur', tone: 'danger' }
}

const MATRIX_LAYERS: { kind: CacheLayerKind; name: string }[] = [
  { kind: 'nginx', name: 'Nginx' },
  { kind: 'cdn', name: 'CDN' },
  { kind: 'static', name: 'Fichiers statiques' },
  { kind: 'app', name: 'Redis / app' }
]
const COUNTED: CacheVerdict[] = ['HIT', 'MISS', 'EXPIRED', 'REVALIDATED']

/**
 * Une colonne par cache, une ligne par requête : on voit directement, pour CHAQUE cache,
 * ce qui a été HIT, MISS, EXPIRED ou REVALIDATED, avec le code de statut de la réponse.
 */
export function CacheProbeCompact({ res }: { res: CacheProbeResult }): JSX.Element {
  if (res.error) return <p className="text-xs text-danger">{res.error}</p>
  const of = (r: CacheProbeResult['requests'][number], k: CacheLayerKind): CacheLayerObservation[] => r.layers.filter((l) => l.layer === k && l.verdict)
  const counts = (k: CacheLayerKind): Record<string, number> => {
    const c: Record<string, number> = {}
    for (const r of res.requests) for (const l of of(r, k)) c[l.verdict as string] = (c[l.verdict as string] ?? 0) + 1
    return c
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {MATRIX_LAYERS.map(({ kind, name }) => {
          const c = counts(kind)
          const seen = COUNTED.some((v) => c[v])
          return (
            <div key={kind} className="rounded-lg border border-border bg-bg-surface p-3">
              <div className="mb-2 text-xs font-semibold">{name}</div>
              {seen ? (
                <div className="flex flex-wrap gap-1.5">
                  {COUNTED.filter((v) => c[v]).map((v) => (
                    <Badge key={v} tone={VERDICT[v].tone}>{v} × {c[v]}</Badge>
                  ))}
                </div>
              ) : (
                <span className="text-[11px] text-text-subtle">non observable : aucun en-tête</span>
              )}
            </div>
          )
        })}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-text-subtle">
            <tr>
              <th className="py-1.5 pr-3">Requête</th>
              <th className="py-1.5 pr-3">Code</th>
              <th className="py-1.5 pr-3">Durée</th>
              {MATRIX_LAYERS.map((l) => <th key={l.kind} className="py-1.5 pr-3">{l.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {res.requests.map((r, i) => {
              const st = describeStatus(r.status)
              return (
                <tr key={i} className="border-t border-border/60 align-top">
                  <td className="py-1.5 pr-3 font-medium">{r.label}</td>
                  <td className="py-1.5 pr-3">
                    <Badge tone={st.tone}>{r.status || '—'}</Badge> <span className="text-text-subtle">{st.label}</span>
                  </td>
                  <td className="py-1.5 pr-3 font-mono">{r.durationMs} ms</td>
                  {MATRIX_LAYERS.map(({ kind }) => {
                    const obs = of(r, kind)
                    return (
                      <td key={kind} className="py-1.5 pr-3">
                        {obs.length === 0 ? <span className="text-text-subtle">—</span> : (
                          <div className="flex flex-col gap-1">
                            {obs.map((o, j) => <span key={j} title={o.evidence}><VerdictBadge o={o} /></span>)}
                          </div>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] leading-snug text-text-subtle">
        <b>HIT</b> servi par le cache · <b>MISS</b> pas en cache, pris à l'origine · <b>EXPIRED</b> copie périmée, à revalider · <b>REVALIDATED</b> 304, la copie est bonne.
        Passe la souris sur un badge pour voir l'en-tête qui l'explique. Les erreurs 4xx/5xx ne sont normalement jamais gardées en cache.
      </p>
    </div>
  )
}
