import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import type { CacheEntryMeta, CacheStats } from '@shared/types'
import { Panel, StatTile } from '@renderer/components/ui/Panel'
import { Button } from '@renderer/components/ui/Button'
import { Badge } from '@renderer/components/ui/Badge'
import { ExplainTag } from '@renderer/components/ui/ExplainTag'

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

export function CachePage(): JSX.Element {
  const [entries, setEntries] = useState<CacheEntryMeta[]>([])
  const [stats, setStats] = useState<CacheStats | null>(null)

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

  const chartData = stats
    ? [
        { name: 'HIT', value: stats.hitCount, color: '#10B981' },
        { name: 'MISS', value: stats.missCount, color: '#6B7280' },
        { name: 'REVALIDATED (304)', value: stats.revalidatedCount, color: '#22D3EE' }
      ]
    : []

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Cache HTTP (RFC 9111)</h1>
        <div className="flex items-center gap-2">
          <ExplainTag topic="cacheControl" />
          <ExplainTag topic="cacheBadges" />
        </div>
      </header>

      <div className="grid grid-cols-5 gap-3">
        <StatTile label="Entrées" value={stats?.totalEntries ?? 0} />
        <StatTile label="Taille utilisée" value={formatBytes(stats?.totalSizeBytes ?? 0)} tone="accent" />
        <StatTile label="Limite configurée" value={formatBytes(stats?.maxSizeBytes ?? 0)} />
        <StatTile label="Octets économisés" value={formatBytes(stats?.bytesSaved ?? 0)} tone="success" />
        <StatTile
          label="Taux de hit"
          value={`${
            stats && stats.hitCount + stats.missCount > 0
              ? Math.round((stats.hitCount / (stats.hitCount + stats.missCount)) * 100)
              : 0
          }%`}
          tone="success"
        />
      </div>

      <Panel title="Répartition HIT / MISS / REVALIDATED">
        <div className="h-56 p-2">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>
                {chartData.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ background: '#1A1F2E', border: '1px solid #262C3D', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel
        title="Explorateur de cache"
        actions={
          <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => void clearAll()}>
            Vider tout le cache
          </Button>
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
                <td colSpan={7} className="px-4 py-4 text-center text-text-subtle">
                  Cache vide. Visitez le lab Docker (Apache/Nginx) pour voir des entrées cacheables.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>
    </div>
  )
}
