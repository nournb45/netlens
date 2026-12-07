import type { ReactNode } from 'react'

export function Panel({
  title,
  actions,
  children,
  className = ''
}: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}): JSX.Element {
  return (
    <div className={`flex flex-col rounded-lg border border-border bg-bg-surface shadow-subtle ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          {typeof title === 'string' ? (
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">{title}</h3>
          ) : (
            title
          )}
          {actions}
        </div>
      )}
      <div className="flex-1 overflow-auto">{children}</div>
    </div>
  )
}

export function StatTile({ label, value, tone = 'default' }: { label: string; value: ReactNode; tone?: 'default' | 'accent' | 'success' | 'warning' }): JSX.Element {
  const toneClass =
    tone === 'accent' ? 'text-accent' : tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-text'
  return (
    <div className="rounded-lg border border-border bg-bg-surface px-4 py-3">
      <div className={`font-mono text-xl font-semibold ${toneClass}`}>{value}</div>
      <div className="mt-1 text-[11px] uppercase tracking-wide text-text-subtle">{label}</div>
    </div>
  )
}
