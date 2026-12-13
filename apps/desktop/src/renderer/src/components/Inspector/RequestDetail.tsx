import { useEffect, useState } from 'react'
import type { ManualResponse, NetworkLogEntry } from '@shared/types'
import { Badge, statusTone } from '@renderer/components/ui/Badge'
import { ExplainTag } from '@renderer/components/ui/ExplainTag'
import { useAppStore } from '@renderer/store/useAppStore'
import { Timeline } from './Timeline'

type Tab = 'headers' | 'preview' | 'raw' | 'timing'

export function RequestDetail(): JSX.Element {
  const networkLog = useAppStore((s) => s.networkLog)
  const selectedId = useAppStore((s) => s.selectedNetworkEntryId)
  const entry = networkLog.find((e) => e.id === selectedId) ?? null
  const [tab, setTab] = useState<Tab>('headers')

  if (!entry) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-text-subtle">
        Sélectionnez une requête pour voir le détail
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex items-center gap-2 overflow-hidden">
          <Badge tone={statusTone(entry.status)}>{entry.status ?? '—'}</Badge>
          <span className="truncate font-mono text-xs text-text-muted" title={entry.url}>
            {entry.method} {entry.url}
          </span>
        </div>
        {entry.blockedReason && <Badge tone="danger">Bloqué</Badge>}
      </div>

      <div className="flex gap-1 border-b border-border px-3 pt-2">
        {(['headers', 'preview', 'raw', 'timing'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-t-md px-3 py-1.5 text-xs font-medium capitalize transition-colors
              ${tab === t ? 'bg-bg-elevated text-text' : 'text-text-subtle hover:text-text'}`}
          >
            {{ headers: 'En-têtes', preview: 'Aperçu', raw: 'Brute', timing: 'Timing' }[t]}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto p-3">
        {tab === 'headers' && <HeadersView entry={entry} />}
        {tab === 'preview' && <PreviewView entry={entry} />}
        {tab === 'raw' && <RawView entry={entry} />}
        {tab === 'timing' && <Timeline timing={entry.timing} />}
      </div>
    </div>
  )
}

/**
 * Un tunnel HTTPS (CONNECT) est chiffré de bout en bout : le proxy ne voit AUCUN en-tête.
 * Pour les montrer quand même, NetLens refait lui-même la requête en tant que client TLS
 * (c'est la seule façon de les lire sans casser le chiffrement) et affiche la vraie réponse.
 */
function TunnelHeadersView({ entry }: { entry: NetworkLogEntry }): JSX.Element {
  const url = `https://${entry.host}/`
  const [res, setRes] = useState<ManualResponse | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => setRes(null), [entry.id])

  async function load(conditional: boolean): Promise<void> {
    setLoading(true)
    try {
      const first = res && conditional ? res : await window.api.network.sendManual({ method: 'GET', url, headers: {}, body: '' })
      if (conditional) {
        const inm = first.headers['etag']
        const ims = first.headers['last-modified']
        const headers: Record<string, string> = {}
        if (inm) headers['If-None-Match'] = inm
        else if (ims) headers['If-Modified-Since'] = ims
        setRes(await window.api.network.sendManual({ method: 'GET', url, headers, body: '' }))
      } else setRes(first)
    } finally {
      setLoading(false)
    }
  }

  const h = res?.headers ?? {}
  return (
    <div className="space-y-3 text-[12px] leading-relaxed">
      <div className="rounded-md border border-warning/30 bg-warning/5 p-3 text-text-muted">
        <b className="text-text">Pourquoi c'est vide ?</b> Cette ligne est un <b>tunnel HTTPS</b> : le navigateur a dit au proxy « ouvre-moi une
        connexion vers <code className="font-mono">{entry.host}:443</code> », puis tout passe chiffré. Le proxy relaie des octets qu'il ne peut pas lire :
        il n'a donc ni les en-têtes, ni le code 200/304 réels. Le « 200 » affiché ici signifie seulement « tunnel ouvert ».
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => void load(false)}
          disabled={loading}
          className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {loading ? 'Requête en cours…' : 'Voir les vrais en-têtes de ' + entry.host}
        </button>
        {res && !res.error && (h['etag'] || h['last-modified']) && (
          <button
            onClick={() => void load(true)}
            disabled={loading}
            className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-bg-elevated disabled:opacity-50"
          >
            Rejouer avec If-None-Match (tester le 304)
          </button>
        )}
      </div>
      {res?.error && <p className="text-danger">Erreur : {res.error}</p>}
      {res && !res.error && (
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge tone={statusTone(res.status)}>{res.status}</Badge>
            <span className="font-medium text-text">{res.statusText}</span>
            <span className="text-text-subtle">· {res.durationMs} ms · requête refaite par NetLens (GET {url})</span>
          </div>
          <HeaderList
            headers={res.headers}
            highlight={['cache-control', 'etag', 'last-modified', 'expires', 'age', 'set-cookie', 'cf-cache-status', 'x-vercel-cache', 'x-cache']}
          />
        </section>
      )}
    </div>
  )
}

function HeadersView({ entry }: { entry: NetworkLogEntry }): JSX.Element {
  if (entry.method === 'CONNECT') return <TunnelHeadersView entry={entry} />
  return (
    <div className="space-y-4 text-[11px]">
      <section>
        <div className="mb-1 flex items-center justify-between">
          <h5 className="font-semibold text-text-muted">En-têtes de requête</h5>
        </div>
        <HeaderList headers={entry.requestHeaders} />
      </section>
      <section>
        <div className="mb-1 flex items-center justify-between">
          <h5 className="font-semibold text-text-muted">En-têtes de réponse</h5>
          {('set-cookie' in entry.responseHeaders || 'cookie' in entry.requestHeaders) && (
            <ExplainTag topic="cookies" />
          )}
        </div>
        <HeaderList headers={entry.responseHeaders} highlight={['set-cookie', 'cookie', 'cache-control', 'etag']} />
      </section>
    </div>
  )
}

function HeaderList({ headers, highlight = [] }: { headers: Record<string, string>; highlight?: string[] }): JSX.Element {
  const rows = Object.entries(headers)
  if (rows.length === 0) return <p className="text-text-subtle">(aucun)</p>
  return (
    <dl className="divide-y divide-border/60 rounded-md border border-border">
      {rows.map(([key, value]) => (
        <div key={key} className={`flex gap-3 px-2.5 py-1.5 font-mono ${highlight.includes(key) ? 'bg-accent-secondary/5' : ''}`}>
          <dt className="w-40 shrink-0 text-text-muted">{key}</dt>
          <dd className="break-all text-text">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function PreviewView({ entry }: { entry: NetworkLogEntry }): JSX.Element {
  const contentType = entry.responseHeaders['content-type'] ?? ''
  if (!entry.bodyPreview) return <p className="text-xs text-text-subtle">Aucun aperçu disponible pour cette requête.</p>
  if (contentType.includes('image')) {
    return <p className="text-xs text-text-subtle">Aperçu binaire non affiché ({contentType}).</p>
  }
  return (
    <pre className="whitespace-pre-wrap break-all rounded-md border border-border bg-bg-elevated p-3 font-mono text-[11px] text-text">
      {entry.bodyPreview}
    </pre>
  )
}

function RawView({ entry }: { entry: NetworkLogEntry }): JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <div>
        <h5 className="mb-1 text-[11px] font-semibold text-text-muted">Requête (telle qu'envoyée sur le réseau)</h5>
        <pre className="whitespace-pre-wrap break-all rounded-md border border-border bg-bg-elevated p-3 font-mono text-[11px]">
          {entry.rawRequest || '(indisponible)'}
        </pre>
      </div>
      <div>
        <h5 className="mb-1 text-[11px] font-semibold text-text-muted">Réponse</h5>
        <pre className="whitespace-pre-wrap break-all rounded-md border border-border bg-bg-elevated p-3 font-mono text-[11px]">
          {entry.rawResponse || '(indisponible — tunnel chiffré)'}
        </pre>
      </div>
    </div>
  )
}
