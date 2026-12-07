import type { TimingBreakdown } from '@shared/types'
import { ExplainTag } from '@renderer/components/ui/ExplainTag'

/**
 * Timeline en cascade façon DevTools : chaque phase du chargement d'une
 * ressource est représentée par un segment proportionnel à sa durée.
 * Une valeur de -1 signifie "non observable" (ex. phases TLS/téléchargement
 * à l'intérieur d'un tunnel CONNECT chiffré, invisible pour le proxy).
 */

const PHASES: { key: keyof TimingBreakdown; label: string; color: string }[] = [
  { key: 'dns', label: 'DNS', color: 'bg-accent-secondary' },
  { key: 'connect', label: 'Connexion TCP', color: 'bg-accent' },
  { key: 'tls', label: 'TLS', color: 'bg-success' },
  { key: 'ttfb', label: 'TTFB', color: 'bg-warning' },
  { key: 'download', label: 'Téléchargement', color: 'bg-text-subtle' }
]

export function Timeline({ timing }: { timing: TimingBreakdown }): JSX.Element {
  const knownTotal = PHASES.reduce((sum, p) => sum + Math.max(0, timing[p.key]), 0) || 1

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h5 className="text-[11px] font-semibold text-text-muted">
          Durée totale : <span className="font-mono text-text">{timing.total} ms</span>
        </h5>
        <ExplainTag topic="connectTunnel" />
      </div>

      <div className="space-y-2">
        {PHASES.map((phase) => {
          const value = timing[phase.key]
          const unknown = value < 0
          const widthPct = unknown ? 0 : Math.max(2, (value / knownTotal) * 100)
          return (
            <div key={phase.key} className="flex items-center gap-3">
              <span className="w-28 shrink-0 text-[11px] text-text-muted">{phase.label}</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-bg-elevated">
                {!unknown && <div className={`h-full rounded-full ${phase.color}`} style={{ width: `${widthPct}%` }} />}
              </div>
              <span className="w-16 shrink-0 text-right font-mono text-[11px] text-text-subtle">
                {unknown ? 'n/a' : `${value} ms`}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
