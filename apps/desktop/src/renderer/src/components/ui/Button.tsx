import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md'

const VARIANT_CLASSES: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent/90 border-transparent',
  secondary: 'bg-bg-elevated text-text hover:bg-border border-border',
  ghost: 'bg-transparent text-text-muted hover:bg-bg-elevated hover:text-text border-transparent',
  danger: 'bg-danger/10 text-danger hover:bg-danger/20 border-danger/30'
}
const SIZE_CLASSES: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-sm gap-2'
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  icon?: ReactNode
}

export function Button({ variant = 'secondary', size = 'md', icon, children, className = '', ...rest }: Props): JSX.Element {
  return (
    <button
      className={`nl-focus-ring inline-flex items-center justify-center rounded-md border font-medium
        transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed
        ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}

export function IconButton({
  icon,
  active,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: ReactNode; active?: boolean }): JSX.Element {
  return (
    <button
      className={`nl-focus-ring flex h-8 w-8 items-center justify-center rounded-md border border-transparent
        text-text-muted transition-colors duration-150 hover:bg-bg-elevated hover:text-text
        disabled:opacity-30 disabled:cursor-not-allowed
        ${active ? 'bg-bg-elevated text-accent' : ''} ${className}`}
      {...rest}
    >
      {icon}
    </button>
  )
}
