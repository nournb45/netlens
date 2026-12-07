import { useMemo, useState } from 'react'
import type { NetworkLogEntry } from '@shared/types'
import { Badge, statusTone } from '@renderer/components/ui/Badge'
import { useAppStore } from '@renderer/store/useAppStore'

const SOURCE_LABEL: Record<NetworkLogEntry['source'], string> = {
  network: 'réseau',
  cache: 'cache',
  revalidated: '304',
  blocked: 'bloqué',
  error: 'erreur'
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

  const filtered = useMemo(() => {
    if (!filter.trim()) return networkLog
    const q = filter.toLowerCase()
    return networkLog.filter((e) => e.url.toLowerCase().includes(q) || e.host.toLowerCase().includes(q))
  }, [networkLog, filter])

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border p-2">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtrer par URL ou domaine…"
          className="h-7 w-full rounded-md border border-border bg-bg-elevated px-2 font-mono text-xs outline-none focus:border-accent"
        />
      </div>
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-[11px]">
          <thead className="sticky top-0 bg-bg-surface text-text-subtle">
            <tr>
              <Th>Méthode</Th>
              <Th>Hôte</Th>
              <Th>Statut</Th>
              <Th>Type</Th>
              <Th>Taille</Th>
              <Th>Durée</Th>
              <Th>Source</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((entry) => (
              <tr
                key={entry.id}
                onClick={() => selectEntry(entry.id)}
                className={`cursor-pointer border-b border-border/60 font-mono hover:bg-bg-elevated/70
                  ${selectedId === entry.id ? 'bg-accent/10' : ''}`}
              >
                <Td>{entry.method}</Td>
                <Td className="max-w-[220px] truncate" title={entry.url}>
                  {entry.host}
                </Td>
                <Td>
                  <Badge tone={statusTone(entry.status)}>{entry.status ?? '—'}</Badge>
                </Td>
                <Td>{entry.resourceType}</Td>
                <Td>{formatSize(entry.sizeBytes)}</Td>
                <Td>{entry.timing.total >= 0 ? `${entry.timing.total} ms` : '—'}</Td>
                <Td>
                  <span
                    className={
                      entry.source === 'cache' || entry.source === 'revalidated'
                        ? 'text-accent-secondary'
                        : entry.source === 'blocked'
                          ? 'text-danger'
                          : 'text-text-subtle'
                    }
                  >
                    {SOURCE_LABEL[entry.source]}
                  </span>
                </Td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="p-4 text-center text-text-subtle">
                  Aucune requête capturée. Naviguez vers une page (idéalement le lab Docker, en HTTP) pour voir
                  apparaître des entrées ici.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Th({ children }: { children: React.ReactNode }): JSX.Element {
  return <th className="px-2 py-1.5 font-medium">{children}</th>
}
function Td({ children, className = '', title }: { children: React.ReactNode; className?: string; title?: string }): JSX.Element {
  return (
    <td className={`px-2 py-1 ${className}`} title={title}>
      {children}
    </td>
  )
}
