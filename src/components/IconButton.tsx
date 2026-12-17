import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  active?: boolean
  children: ReactNode
}

export function IconButton({ label, active, children, className = '', ...rest }: Props) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={[
        'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors duration-150',
        'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]',
        'disabled:cursor-not-allowed disabled:opacity-40',
        active ? 'tool-active' : '',
        className,
      ].join(' ')}
      {...rest}
    >
      {children}
    </button>
  )
}
