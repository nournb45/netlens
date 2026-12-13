import { useEffect, useState } from 'react'
import { useActiveSite } from '@renderer/lib/useActiveSite'
import { sameSite } from '@renderer/lib/site'
import { RefreshCw, Trash2, Database, HardDrive, Gauge, PiggyBank, Percent, Boxes, PlayCircle } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CacheEntryMeta, CacheProbeResult, CacheStats } from '@shared/types'
import { CacheProbeCompact } from '@renderer/components/manual/CacheProbeTool'
import { Panel, StatTile } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { Badge } from '@renderer/components/ui/Badge'
import { ExplainTag } from '@renderer/components/ui/ExplainTag'
import { PageHeader, TryBar } from '@renderer/components/ui/PageHeader'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { openInTab } from '@renderer/lib/openInTab'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`
  return `${(bytes / 1024 / 1024).toFixed(2)} Mo`
}

const BADGE_TONE = {
  HIT: 'success',
  MISS: 'neutral',
  REVALIDATED: 'secondary',
  STALE: 'warning',
  BYPASS: 'neutral'
} as const

const BADGE_HELP: { badge: 'MISS' | 'HIT' | 'REVALIDATED'; tone: 'neutral' | 'success' | 'secondary'; what: string; why: string; where: string }[] = [
  {
    badge: 'MISS',
    tone: 'neutral',
    what: "La réponse n'était pas dans le cache : NetLens est allé la chercher sur le réseau.",
    why: "C'est le cas à la première visite, ou quand l'entrée a été supprimée ou n'est pas cacheable (no-store, Set-Cookie…). La réponse est ensuite stockée si les en-têtes l'autorisent.",
    where: 'Colonne « Source » = réseau.'
  },
  {
    badge: 'HIT',
    tone: 'success',
    what: "La réponse était dans le cache ET encore fraîche : aucun octet n'a transité sur le réseau.",
    why: "Tant que l'âge de la réponse est inférieur au max-age de Cache-Control (ou à Expires), le cache a le droit de la rejouer sans demander au serveur (RFC 9111).",
    where: 'Colonne « Source » = cache, durée proche de 0 ms.'
  },
  {
    badge: 'REVALIDATED',
    tone: 'secondary',
    what: 'La copie était périmée : NetLens a demandé au serveur « a-t-elle changé ? » et il a répondu 304 Not Modified.',
    why: "NetLens envoie If-None-Match (ETag) ou If-Modified-Since. Un 304 ne contient pas de corps : on garde la copie locale et on économise le transfert.",
    where: 'Colonne « Source » = 304.'
  }
]

const TESTS: { title: string; action: string; expected: string; why: string }[] = [
  {
    title: 'MISS : première visite',
    action: 'Clique sur « Ouvrir Apache », puis ouvre l\'inspecteur.',
    expected: 'Une ligne MISS par fichier (page, CSS, JS) et des entrées dans l\'explorateur ci-dessous.',
    why: "Le cache est vide : tout vient du réseau. C'est le point de départ de référence."
  },
  {
    title: 'HIT : rechargement rapide',
    action: 'Recharge la page (Ctrl/Cmd+R) dans les 30 secondes.',
    expected: 'Les mêmes fichiers passent en HIT, durée ≈ 0 ms, le compteur « Octets économisés » monte.',
    why: "Les réponses sont encore fraîches (Cache-Control: max-age) : le serveur n'est même pas contacté."
  },
  {
    title: 'REVALIDATED : copie périmée',
    action: 'Attends ~30 s puis recharge. Pour forcer : Ctrl/Cmd+Maj+R ignore le cache.',
    expected: 'Le badge passe à REVALIDATED (304) : le serveur confirme sans renvoyer le contenu.',
    why: "Fraîcheur épuisée ≠ contenu modifié : une requête conditionnelle coûte quelques octets au lieu de tout retélécharger."
  }
]

export function CachePage(): JSX.Element {
  const { site, following } = useActiveSite()
  const [showAll, setShowAll] = useState(false)
  const [probe, setProbe] = useState<CacheProbeResult | null>(null)
  const [probing, setProbing] = useState(false)
  const [source, setSource] = useState<'site' | 'local'>('site')
  const followedUrl = following && site ? site.url : null

  // Les caches DISTANTS (Nginx, CDN, Redis, fichiers statiques) ne passent pas par le cache local de
  // NetLens : on les lit dans les en-têtes de réponse, en sondant le site actif (HTTP comme HTTPS).
  async function runProbe(url: string): Promise<void> {
    setProbing(true)
    try {
      setProbe(await window.api.cache.probe(url))
    } catch (e) {
      setProbe({ inputUrl: url, finalUrl: null, requests: [], staticUrl: null, detected: [], advice: [], error: e instanceof Error ? e.message : String(e) })
    } finally {
      setProbing(false)
    }
  }
  useEffect(() => {
    if (!followedUrl) {
      setProbe(null)
      return
    }
    void runProbe(followedUrl)
  }, [followedUrl])
  const [allEntries, setEntries] = useState<CacheEntryMeta[]>([])
  const [stats, setStats] = useState<CacheStats | null>(null)

  const siteFilter = following && site && !showAll ? site : null
  const entries = siteFilter
    ? allEntries.filter((e) => {
        try {
          return sameSite(new URL(e.url).hostname, siteFilter.host)
        } catch {
          return false
        }
      })
    : allEntries

  async function refresh(): Promise<void> {
    const [list, s] = await Promise.all([window.api.cache.list(), window.api.cache.stats()])
    setEntries(list)
    setStats(s)
  }

  useEffect(() => {
    void refresh()
    const id = setInterval(refresh, 2000)
    return () => clearInterval(id)
  }, [])

  async function clearAll(): Promise<void> {
    await window.api.cache.clear()
    await refresh()
  }
  async function remove(key: string): Promise<void> {
    await window.api.cache.deleteEntry(key)
    await refresh()
  }

  // Comptage COHÉRENT avec le tableau : chaque verdict de chaque couche compte une fois
  // (DYNAMIC et BYPASS ne sont ni un succès ni un échec de cache : ils ne sont pas comptés).
  const observed = { hit: 0, miss: 0, reval: 0, exp: 0 }
  for (const r of probe?.requests ?? []) {
    for (const l of r.layers) {
      if (l.verdict === 'HIT' || l.verdict === 'STALE') observed.hit++
      else if (l.verdict === 'MISS') observed.miss++
      else if (l.verdict === 'EXPIRED') observed.exp++
      else if (l.verdict === 'REVALIDATED') observed.reval++
    }
  }
  const hasObserved = observed.hit + observed.miss + observed.reval + observed.exp > 0
  // Pour un site HTTPS le cache local ne voit rien (tunnel chiffré) : on bascule sur ce que la sonde a observé.
  const useSite = !!followedUrl && hasObserved && source === 'site'
  const counts = useSite
    ? observed
    : { hit: stats?.hitCount ?? 0, miss: stats?.missCount ?? 0, reval: stats?.revalidatedCount ?? 0, exp: 0 }

  const hasData = counts.hit + counts.miss + counts.reval + counts.exp > 0
  // Taux de hit = HIT / (HIT + MISS + EXPIRED) : une revalidation (304) n'est ni l'un ni l'autre.
  const hitRate = counts.hit + counts.miss + counts.exp > 0 ? Math.round((counts.hit / (counts.hit + counts.miss + counts.exp)) * 100) : 0

  const chartData = [
    { name: 'HIT', value: counts.hit, color: 'var(--nl-success)' },
    { name: 'MISS', value: counts.miss, color: 'var(--nl-text-subtle)' },
    { name: 'EXPIRED', value: counts.exp, color: 'var(--nl-warning)' },
    { name: 'REVALIDATED', value: counts.reval, color: 'var(--nl-accent-secondary)' }
  ]

  // Répartition par code HTTP (200, 304...) et durée par requête, issues de la sonde.
  const codeCounts = new Map<number, number>()
  for (const r of probe?.requests ?? []) codeCounts.set(r.status, (codeCounts.get(r.status) ?? 0) + 1)
  const codeData = [...codeCounts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([code, n]) => ({
      name: String(code),
      n,
      color: code < 300 ? 'var(--nl-success)' : code < 400 ? 'var(--nl-accent-secondary)' : code < 500 ? 'var(--nl-warning)' : 'var(--nl-danger)'
    }))
  const timeData = (probe?.requests ?? []).map((r, i) => ({
    name: `${i + 1}`,
    label: r.label,
    ms: Math.round(r.durationMs),
    code: r.status,
    color: r.status === 304 ? 'var(--nl-accent-secondary)' : r.status < 300 ? 'var(--nl-success)' : 'var(--nl-warning)'
  }))
  // Cache local NetLens uniquement (toujours à jour, rafraîchi toutes les 2 s).
  const lifecycle = [
    { name: '200 OK · réseau (1er appel)', n: stats?.missCount ?? 0, color: 'var(--nl-text-subtle)' },
    { name: '200 · servi depuis le cache', n: stats?.hitCount ?? 0, color: 'var(--nl-success)' },
    { name: '304 Non modifié (revalidé)', n: stats?.revalidatedCount ?? 0, color: 'var(--nl-accent-secondary)' }
  ]
  const tip = {
    background: 'var(--nl-elevated)',
    border: '1px solid var(--nl-border)',
    borderRadius: 8,
    fontSize: 12,
    color: 'var(--nl-text)'
  }

  return (
    <div className="nl-page space-y-5">
      <PageHeader
        icon={Database}
        title="Cache HTTP — ne pas retélécharger"
        subtitle="Quand une réponse est encore « fraîche », NetLens la rejoue depuis le disque au lieu de redemander au serveur. Les badges disent ce qui s'est passé : MISS (réseau), HIT (cache), REVALIDATED (le serveur confirme que rien n'a changé, code 304)."
        actions={
          <>
            <ExplainTag topic="cacheControl" />
            <ExplainTag topic="cacheBadges" />
          </>
        }
      />

      {followedUrl && site && (
        <Panel
          title={`Caches observés sur ${site.host}`}
          actions={
            <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} onClick={() => void runProbe(followedUrl)} disabled={probing}>
              {probing ? 'Sondage…' : 'Re-sonder'}
            </Button>
          }
        >
          <div className="p-4">
            {probing && !probe && <p className="text-xs text-accent">Analyse du site en cours…</p>}
            {probe && <CacheProbeCompact res={probe} />}
          </div>
        </Panel>
      )}

      <TryBar label="Voir MISS → HIT">
        <Button size="sm" variant="primary" icon={<PlayCircle size={13} />} onClick={() => void openInTab('http://localhost:8081/', { inspector: true })}>
          Ouvrir Apache (cacheable)
        </Button>
        <span className="text-xs text-text-subtle">
          Charge la page, puis recharge-la (Ctrl/Cmd+R) : la ligne passe de MISS à HIT. Après ~30 s : REVALIDATED.
        </span>
      </TryBar>

      <div className="grid grid-cols-5 gap-3">
        <StatTile icon={Boxes} label="Entrées" hint="Réponses stockées" value={stats?.totalEntries ?? 0} />
        <StatTile icon={HardDrive} label="Taille utilisée" value={formatBytes(stats?.totalSizeBytes ?? 0)} tone="accent" />
        <StatTile icon={Gauge} label="Limite configurée" value={formatBytes(stats?.maxSizeBytes ?? 0)} />
        <StatTile icon={PiggyBank} label="Octets économisés" hint="Non retéléchargés" value={formatBytes(stats?.bytesSaved ?? 0)} tone="success" />
        <StatTile
          icon={Percent}
          label="Taux de hit"
          value={`${hitRate}%`}
          tone="success"
        />
      </div>

      <Panel title="Cycle de vie d'une ressource dans le cache" actions={<span className="text-xs text-text-subtle">En direct : recharge une page (Cmd+R) et regarde les barres bouger</span>}>
        <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={lifecycle} layout="vertical" margin={{ left: 8, right: 24 }}>
                  <CartesianGrid stroke="var(--nl-border)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--nl-text-muted)' }} />
                  <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 12, fill: 'var(--nl-text)' }} />
                  <Tooltip contentStyle={tip} cursor={{ fill: 'transparent' }} formatter={(v) => [`${v} réponse(s)`, '']} />
                  <Bar dataKey="n" radius={[0, 6, 6, 0]} isAnimationActive={false}>
                    {lifecycle.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <ol className="space-y-3 text-xs leading-relaxed text-text-muted lg:col-span-2">
            <li>
              <b className="text-text">1. Premier appel → 200 OK.</b> Rien en cache : la ressource vient du réseau (MISS), puis elle est stockée.
            </li>
            <li>
              <b className="text-text">2. Rappel tant qu'elle est fraîche → depuis le cache.</b> Aucune requête ne part : la copie locale est rejouée (HIT).
            </li>
            <li>
              <b className="text-text">3. Rappel quand elle est périmée → 304 Not Modified.</b> NetLens demande « a-t-elle changé ? » (If-None-Match) ; le serveur répond 304 sans corps et la copie locale est réutilisée.
            </li>
          </ol>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <Panel title="Répartition des réponses" className="lg:col-span-2">
          <div className="flex flex-col items-center gap-4 p-5">
            {followedUrl && site && hasObserved && (
              <div className="flex gap-1 rounded-md bg-bg-elevated p-1 text-xs">
                {(
                  [
                    ['site', `Site : ${site.host}`],
                    ['local', 'Cache local NetLens']
                  ] as ['site' | 'local', string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setSource(id)}
                    className={`max-w-[200px] truncate rounded px-2.5 py-1 ${source === id ? 'bg-bg-surface font-medium text-text shadow-subtle' : 'text-text-muted'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="relative h-52 w-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={hasData ? chartData : [{ name: 'vide', value: 1, color: 'var(--nl-border)' }]}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={66}
                    outerRadius={90}
                    paddingAngle={hasData ? 3 : 0}
                    stroke="none"
                  >
                    {(hasData ? chartData : [{ name: 'vide', color: 'var(--nl-border)' }]).map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  {hasData && (
                    <Tooltip
                      contentStyle={{
                        background: 'var(--nl-elevated)',
                        border: '1px solid var(--nl-border)',
                        borderRadius: 8,
                        fontSize: 12,
                        color: 'var(--nl-text)'
                      }}
                    />
                  )}
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-3xl font-semibold">{hitRate}%</span>
                <span className="text-[11px] uppercase tracking-wide text-text-subtle">taux de hit</span>
              </div>
            </div>
            <div className="grid w-full grid-cols-2 gap-2 text-center sm:grid-cols-4">
              {chartData.map((d) => (
                <div key={d.name} className="rounded-md bg-bg-elevated px-2 py-2">
                  <div className="font-mono text-lg font-semibold">{d.value}</div>
                  <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-text-subtle">
                    <span className="h-2 w-2 rounded-full" style={{ background: d.color }} />
                    {d.name}
                  </div>
                </div>
              ))}
            </div>
            {!hasData && (
              <p className="text-center text-xs text-text-subtle">
                Aucune réponse HTTP mise en cache pour l'instant : lance un test ci-contre.
              </p>
            )}
          </div>
        </Panel>

        {followedUrl && codeData.length > 0 && (
          <Panel title="Codes de réponse et durées (sonde)" className="lg:col-span-5">
            <div className="grid grid-cols-1 gap-6 p-5 md:grid-cols-2">
              <div>
                <p className="mb-2 text-xs text-text-muted">Nombre de réponses par code HTTP : 200 = servi, 304 = « inchangé », la copie est réutilisée.</p>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={codeData}>
                      <CartesianGrid stroke="var(--nl-border)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--nl-text-muted)' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--nl-text-muted)' }} width={24} />
                      <Tooltip contentStyle={tip} cursor={{ fill: 'transparent' }} formatter={(v) => [`${v} réponse(s)`, 'Total']} labelFormatter={(l) => `Code ${l}`} />
                      <Bar dataKey="n" radius={[4, 4, 0, 0]}>
                        {codeData.map((d) => (
                          <Cell key={d.name} fill={d.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs text-text-muted">Durée de chaque requête de la sonde (ms) : une réponse venue d'un cache ou un 304 est en général plus rapide.</p>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={timeData}>
                      <CartesianGrid stroke="var(--nl-border)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--nl-text-muted)' }} />
                      <YAxis tick={{ fontSize: 11, fill: 'var(--nl-text-muted)' }} width={40} />
                      <Tooltip contentStyle={tip} cursor={{ fill: 'transparent' }} formatter={(v, _n, item) => [`${v} ms (code ${item.payload.code})`, item.payload.label]} labelFormatter={() => ''} />
                      <Bar dataKey="ms" radius={[4, 4, 0, 0]}>
                        {timeData.map((d) => (
                          <Cell key={d.name} fill={d.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </Panel>
        )}

        <Panel title="Comment lire les badges ?" className="lg:col-span-3">
          <div className="divide-y divide-border">
            {BADGE_HELP.map((b) => (
              <div key={b.badge} className="flex items-start gap-4 p-4">
                <div className="w-28 shrink-0 pt-0.5">
                  <Badge tone={b.tone}>{b.badge}</Badge>
                </div>
                <div className="min-w-0 space-y-1 text-xs leading-relaxed">
                  <p className="font-medium text-text">{b.what}</p>
                  <p className="text-text-muted">{b.why}</p>
                  <p className="text-text-subtle">
                    <span className="font-semibold text-accent-secondary">Dans l'inspecteur : </span>
                    {b.where}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="Trois tests guidés">
        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-3">
          {TESTS.map((t, i) => (
            <div key={t.title} className="nl-card-hover flex flex-col gap-2 rounded-lg border border-border bg-bg-elevated/50 p-4">
              <div className="flex items-center gap-2">
                <span className="nl-gradient-bg flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white">{i + 1}</span>
                <h4 className="text-sm font-semibold">{t.title}</h4>
              </div>
              <p className="text-xs leading-relaxed text-text-muted">
                <span className="font-semibold text-text">Action : </span>
                {t.action}
              </p>
              <p className="text-xs leading-relaxed text-text-muted">
                <span className="font-semibold text-text">Attendu : </span>
                {t.expected}
              </p>
              <p className="text-xs leading-relaxed text-text-subtle">
                <span className="font-semibold text-accent-secondary">Pourquoi : </span>
                {t.why}
              </p>
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title={siteFilter ? `Explorateur de cache — ${siteFilter.host}` : 'Explorateur de cache'}
        actions={
          <div className="flex items-center gap-2">
            {following && site && (
              <Button size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Filtrer sur le site' : 'Tout afficher'}
              </Button>
            )}
            <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => void clearAll()}>
              Vider tout le cache
            </Button>
          </div>
        }
      >
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-bg-surface text-text-subtle">
            <tr>
              <th className="px-4 py-2">URL</th>
              <th className="px-4 py-2">Badge</th>
              <th className="px-4 py-2">Taille</th>
              <th className="px-4 py-2">Fraîcheur restante</th>
              <th className="px-4 py-2">ETag</th>
              <th className="px-4 py-2">Hits</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="font-mono">
            {entries.map((e) => (
              <tr key={e.key} className="border-t border-border/60">
                <td className="max-w-[320px] truncate px-4 py-2" title={e.url}>
                  {e.url}
                </td>
                <td className="px-4 py-2">
                  <Badge tone={BADGE_TONE[e.lastBadge]}>{e.lastBadge}</Badge>
                </td>
                <td className="px-4 py-2">{formatBytes(e.sizeBytes)}</td>
                <td className="px-4 py-2">
                  {e.remainingFreshSeconds > 0 ? `${e.remainingFreshSeconds}s` : <span className="text-warning">périmé</span>}
                </td>
                <td className="max-w-[140px] truncate px-4 py-2">{e.etag ?? '—'}</td>
                <td className="px-4 py-2">{e.hitCount}</td>
                <td className="px-4 py-2">
                  <button onClick={() => void remove(e.key)} className="text-text-subtle hover:text-danger">
                    <Trash2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    icon={Database}
                    title={siteFilter ? `Rien en cache pour ${siteFilter.host}` : 'Le cache est vide'}
                    description={siteFilter?.isHttps ? `${siteFilter.host} est en HTTPS : la réponse voyage dans un tunnel chiffré que NetLens ne peut pas lire, donc rien n'est mis en cache ici. Pour voir MISS / HIT / EXPIRED d'un site HTTPS (Nginx, CDN, Redis, fichiers statiques), ouvre Test manuel → Test du cache.` : `Seules les réponses HTTP en clair sont mises en cache. Les sites HTTPS passent dans un tunnel chiffré que NetLens ne peut pas lire. Lance une page du lab pour remplir ce tableau.`}
                  >
                    <Button size="sm" variant="primary" onClick={() => void openInTab('http://localhost:8081/', { inspector: true })}>
                      Ouvrir Apache
                    </Button>
                    <Button size="sm" onClick={() => void openInTab('http://localhost:8082/apache/', { inspector: true })}>
                      Ouvrir Nginx → Apache
                    </Button>
                  </EmptyState>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>
    </div>
  )
}
