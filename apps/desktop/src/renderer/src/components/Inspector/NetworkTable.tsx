import { useMemo, useState } from 'react'
import type { NetworkLogEntry } from '@shared/types'
import { Badge, statusTone } from '@renderer/components/ui/Badge'
import { useAppStore } from '@renderer/store/useAppStore'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { Button } from '@renderer/components/ui/Button'
import { openInTab } from '@renderer/lib/openInTab'
import { useActiveSite } from '@renderer/lib/useActiveSite'
import { sameSite } from '@renderer/lib/site'
import { Radar } from 'lucide-react'

const STATUS_TEXT: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  204: 'No Content',
  206: 'Partial Content',
  301: 'Moved Permanently',
  302: 'Found',
  304: 'Not Modified',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable'
}

type Kind = 'network' | 'cache' | 'notmodified' | 'redirect' | 'error' | 'tunnel'
type Filter = 'all' | Kind

/** Classe une ligne comme le ferait l'onglet « Réseau » d'un navigateur. */
function kindOf(e: NetworkLogEntry): Kind {
  if (e.method === 'CONNECT') return 'tunnel'
  if (e.source === 'cache') return 'cache'
  if (e.status === 304 || e.source === 'revalidated') return 'notmodified'
  if (e.status !== null && e.status >= 300 && e.status < 400) return 'redirect'
  if (e.source === 'blocked' || e.source === 'error' || (e.status !== null && e.status >= 400)) return 'error'
  return 'network'
}

const KIND_META: Record<Kind, { label: string; hint: string; tone: string }> = {
  network: { label: '200 OK · réseau', hint: 'Premier appel : la réponse vient du serveur', tone: 'text-success' },
  cache: { label: '200 · depuis le cache', hint: 'Copie encore fraîche : aucune requête envoyée au serveur', tone: 'text-accent' },
  notmodified: { label: '304 Non modifié', hint: "Le serveur confirme que la copie en cache est toujours bonne", tone: 'text-accent-secondary' },
  redirect: { label: '3xx Redirection', hint: "Le serveur renvoie vers une autre adresse", tone: 'text-warning' },
  error: { label: 'Erreurs', hint: 'Statut 4xx/5xx, domaine bloqué ou connexion impossible', tone: 'text-danger' },
  tunnel: { label: 'HTTPS (tunnel)', hint: 'Connexion chiffrée : le contenu n’est pas visible', tone: 'text-text-subtle' }
}

function fileName(url: string): string {
  try {
    const u = new URL(url)
    const last = u.pathname.split('/').filter(Boolean).pop()
    return (last ?? '/') + (u.search ? u.search.slice(0, 20) : '')
  } catch {
    return url
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`
  return `${(bytes / 1024 / 1024).toFixed(2)} Mo`
}

export function NetworkTable(): JSX.Element {
  const networkLog = useAppStore((s) => s.networkLog)
  const selectedId = useAppStore((s) => s.selectedNetworkEntryId)
  const selectEntry = useAppStore((s) => s.selectNetworkEntry)
  const [filter, setFilter] = useState('')
  const { site, following } = useActiveSite()
  const [showAll, setShowAll] = useState(false)
  const [kind, setKind] = useState<Filter>('all')
  // Suivi automatique : on ne montre que les requêtes du site actif (même site = mêmes 2 derniers libellés).
  const siteFilter = following && site && !showAll ? site : null

  const scoped = useMemo(
    () => (siteFilter ? networkLog.filter((e) => sameSite(e.host, siteFilter.host)) : networkLog),
    [networkLog, siteFilter]
  )
  const counts = useMemo(() => {
    const c: Record<Kind, number> = { network: 0, cache: 0, notmodified: 0, redirect: 0, error: 0, tunnel: 0 }
    for (const e of scoped) c[kindOf(e)]++
    return c
  }, [scoped])

  const filtered = useMemo(() => {
    // « Tout » masque les tunnels CONNECT (bruit) : ils restent accessibles via leur compteur.
    const base = kind === 'all' ? scoped.filter((e) => kindOf(e) !== 'tunnel') : scoped.filter((e) => kindOf(e) === kind)
    if (!filter.trim()) return base
    const q = filter.toLowerCase()
    return base.filter((e) => e.url.toLowerCase().includes(q) || e.host.toLowerCase().includes(q))
  }, [scoped, kind, filter])

  return (
    <div className="flex h-full flex-col">
      {following && site && (
        <div className="flex items-center gap-2 border-b border-border bg-accent/5 px-3 py-1.5 text-[11px] text-text-muted">
          <span>
            Site actif : <b className="font-mono text-text">{site.host}</b>
            {site.isHttps ? ' · HTTPS (tunnel chiffré, métadonnées seulement)' : ''}
          </span>
          <button onClick={() => setShowAll(!showAll)} className="ml-auto text-accent hover:underline">
            {showAll ? 'Filtrer sur ce site' : 'Tout afficher'}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-2">
        <Chip active={kind === 'all'} onClick={() => setKind('all')}>
          Tout <b>{scoped.length - counts.tunnel}</b>
        </Chip>
        {(['network', 'cache', 'notmodified', 'redirect', 'error'] as Kind[]).map((k) => (
          <Chip key={k} active={kind === k} onClick={() => setKind(kind === k ? 'all' : k)} title={KIND_META[k].hint}>
            <span className={KIND_META[k].tone}>●</span> {KIND_META[k].label} <b>{counts[k]}</b>
          </Chip>
        ))}
        {counts.tunnel > 0 && (
          <Chip active={kind === 'tunnel'} onClick={() => setKind(kind === 'tunnel' ? 'all' : 'tunnel')} title={KIND_META.tunnel.hint}>
            <span className={KIND_META.tunnel.tone}>●</span> {KIND_META.tunnel.label} <b>{counts.tunnel}</b>
          </Chip>
        )}
      </div>
      <div className="border-b border-border p-2">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtrer par URL ou domaine…"
          className="h-7 w-full rounded-md border border-border bg-bg-elevated px-2 font-mono text-xs outline-none focus:border-accent"
        />
      </div>
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-bg-surface text-text-subtle">
            <tr>
              <Th>Méthode</Th>
              <Th>Nom</Th>
              <Th>Statut</Th>
              <Th>Origine de la réponse</Th>
              <Th>Type</Th>
              <Th>Taille</Th>
              <Th>Durée</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((entry) => {
              const k = kindOf(entry)
              const meta = KIND_META[k]
              return (
                <tr
                  key={entry.id}
                  onClick={() => selectEntry(entry.id)}
                  className={`cursor-pointer border-b border-border/60 hover:bg-bg-elevated/70 ${selectedId === entry.id ? 'bg-accent/10' : ''}`}
                >
                  <Td className="font-mono font-semibold">{entry.method}</Td>
                  <Td className="max-w-[260px]" title={entry.url}>
                    <div className="truncate font-medium text-text">{entry.method === 'CONNECT' ? entry.host : fileName(entry.url)}</div>
                    {entry.method !== 'CONNECT' && <div className="truncate font-mono text-[10.5px] text-text-subtle">{entry.host}</div>}
                  </Td>
                  <Td>
                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                      <Badge tone={statusTone(entry.status)}>{entry.status ?? '—'}</Badge>
                      <span className="text-text-muted">{entry.status ? STATUS_TEXT[entry.status] ?? '' : ''}</span>
                    </div>
                  </Td>
                  <Td>
                    <span className={`whitespace-nowrap font-medium ${meta.tone}`} title={meta.hint}>
                      {meta.label}
                    </span>
                  </Td>
                  <Td className="font-mono">{entry.resourceType}</Td>
                  <Td className="whitespace-nowrap font-mono">{k === 'cache' ? '(cache)' : formatSize(entry.sizeBytes)}</Td>
                  <Td className="whitespace-nowrap font-mono">
                    {k === 'cache' ? '≈ 0 ms' : k === 'tunnel' ? 'tunnel' : entry.timing.total >= 0 ? `${entry.timing.total} ms` : '—'}
                  </Td>
                </tr>
              )
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    icon={Radar}
                    title={siteFilter ? `Aucune requête pour ${siteFilter.host}` : 'Aucune requête capturée'}
                    description={siteFilter?.isHttps ? `${siteFilter.host} est en HTTPS : seule la connexion chiffrée (CONNECT) est visible, jamais les fichiers chargés. Utilise Test manuel → Test du cache (verdicts MISS / HIT) ou Tracé de route pour voir ses en-têtes.` : `Chaque fichier chargé par une page (HTML, CSS, script, image) apparaît ici comme une ligne. Les sites HTTPS ne montrent qu'une connexion chiffrée ; les pages HTTP du lab montrent tout le détail.`}
                  >
                    <Button size="sm" variant="primary" onClick={() => void openInTab('http://localhost:8081/', { inspector: true })}>
                      Ouvrir une page du lab
                    </Button>
                  </EmptyState>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Chip({ active, onClick, children, title }: { active: boolean; onClick: () => void; children: React.ReactNode; title?: string }): JSX.Element {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${active ? 'border-accent bg-accent/10 text-text' : 'border-border text-text-muted hover:bg-bg-elevated'}`}
    >
      {children}
    </button>
  )
}

function Th({ children }: { children: React.ReactNode }): JSX.Element {
  return <th className="px-3 py-2 font-medium">{children}</th>
}
function Td({ children, className = '', title }: { children: React.ReactNode; className?: string; title?: string }): JSX.Element {
  return (
    <td className={`px-3 py-1.5 ${className}`} title={title}>
      {children}
    </td>
  )
}
