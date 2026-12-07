import { useEffect, useState } from 'react'
import { Waypoints, Database, Gauge } from 'lucide-react'
import type { CacheStats, ProxyStats } from '@shared/types'
import { useAppStore } from '@renderer/store/useAppStore'

export function StatusBar(): JSX.Element {
  const [proxyStats, setProxyStats] = useState<ProxyStats | null>(null)
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null)
  const settings = useAppStore((s) => s.settings)
  const networkLog = useAppStore((s) => s.networkLog)

  useEffect(() => {
    let active = true
    async function poll(): Promise<void> {
      const [p, c] = await Promise.all([window.api.proxy.stats(), window.api.cache.stats()])
      if (active) {
        setProxyStats(p)
        setCacheStats(c)
      }
    }
    void poll()
    const id = setInterval(poll, 2000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [])

  const hitRate =
    cacheStats && cacheStats.hitCount + cacheStats.missCount > 0
      ? Math.round((cacheStats.hitCount / (cacheStats.hitCount + cacheStats.missCount)) * 100)
      : 0

  const recentTimed = networkLog.slice(-50).filter((e) => e.timing.total > 0)
  const avgLatency =
    recentTimed.length > 0 ? Math.round(recentTimed.reduce((s, e) => s + e.timing.total, 0) / recentTimed.length) : 0

  const modeLabel =
    settings?.proxy.mode === 'direct' ? 'Direct' : settings?.proxy.mode === 'upstream' ? 'Proxy amont' : 'NetLens'

  return (
    <div className="flex h-6 shrink-0 items-center gap-4 border-t border-border bg-bg-surface px-3 text-[11px] text-text-subtle">
      <span className="flex items-center gap-1.5">
        <Waypoints size={11} /> Mode : <span className="text-text-muted">{modeLabel}</span>
      </span>
      <span>Requêtes : {proxyStats?.totalRequests ?? 0}</span>
      <span className="flex items-center gap-1.5">
        <Database size={11} /> Cache hit : {hitRate}%
      </span>
      <span className="flex items-center gap-1.5">
        <Gauge size={11} /> Latence moy. : {avgLatency} ms
      </span>
      {proxyStats && proxyStats.blockedRequests > 0 && (
        <span className="text-warning">Bloquées : {proxyStats.blockedRequests}</span>
      )}
    </div>
  )
}
