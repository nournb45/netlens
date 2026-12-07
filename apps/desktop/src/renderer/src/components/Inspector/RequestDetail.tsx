import { useState } from 'react'
import type { NetworkLogEntry } from '@shared/types'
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

function HeadersView({ entry }: { entry: NetworkLogEntry }): JSX.Element {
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
