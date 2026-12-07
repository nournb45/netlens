import type { ReactNode } from 'react'

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'accent' | 'secondary'

const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'bg-bg-elevated text-text-muted border-border',
  success: 'bg-success/10 text-success border-success/30',
  warning: 'bg-warning/10 text-warning border-warning/30',
  danger: 'bg-danger/10 text-danger border-danger/30',
  accent: 'bg-accent/10 text-accent border-accent/30',
  secondary: 'bg-accent-secondary/10 text-accent-secondary border-accent-secondary/30'
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }): JSX.Element {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-[11px] font-mono font-medium ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  )
}

export function statusTone(status: number | null): Tone {
  if (status === null) return 'neutral'
  if (status < 300) return 'success'
  if (status < 400) return 'secondary'
  if (status < 500) return 'warning'
  return 'danger'
}
