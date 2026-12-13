import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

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

export function StatTile({
  label,
  value,
  tone = 'default',
  icon: Icon,
  hint
}: {
  label: string
  value: ReactNode
  tone?: 'default' | 'accent' | 'success' | 'warning'
  icon?: LucideIcon
  hint?: string
}): JSX.Element {
  const toneClass =
    tone === 'accent' ? 'text-accent' : tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-text'
  const bgClass =
    tone === 'accent' ? 'bg-accent/10' : tone === 'success' ? 'bg-success/10' : tone === 'warning' ? 'bg-warning/10' : 'bg-bg-elevated'
  return (
    <div className="nl-card-hover flex items-start justify-between gap-2 rounded-lg border border-border bg-bg-surface px-4 py-3.5 shadow-subtle" title={hint}>
      <div className="min-w-0">
        <div className={`truncate font-mono text-2xl font-semibold leading-tight ${toneClass}`}>{value}</div>
        <div className="mt-1 text-[11px] font-medium uppercase tracking-wide text-text-subtle">{label}</div>
        {hint && <div className="mt-1 text-[11px] leading-snug text-text-subtle">{hint}</div>}
      </div>
      {Icon && (
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${bgClass} ${toneClass}`}>
          <Icon size={16} />
        </div>
      )}
    </div>
  )
}
