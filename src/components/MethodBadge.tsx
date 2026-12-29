import { cn } from 'cn'
import type { HttpMethod } from '@/lib/openapi'

// Mapped onto Hieda no Akyuu's palette: vest green, wisteria purple, sleeve yellow, blossom pink, obi crimson
const METHOD_CLASSES: Record<HttpMethod, string> = {
  get: 'border-secondary/30 bg-secondary-container text-on-secondary-container',
  post: 'border-primary/30 bg-primary-container text-on-primary-container',
  put: 'border-sleeve/35 bg-sleeve-container text-on-sleeve-container',
  patch: 'border-tertiary/30 bg-tertiary-container text-on-tertiary-container',
  delete: 'border-destructive/35 bg-destructive-container text-on-destructive-container',
  head: 'border-border bg-surface-high text-foreground',
  options: 'border-border bg-surface-high text-foreground',
  trace: 'border-border bg-surface-high text-foreground',
}

// Expressive playful silhouettes per HTTP verb while keeping monospace legibility crisp
const METHOD_SHAPES: Record<HttpMethod, string> = {
  get: 'rounded-full',
  post: 'rounded-[9px] rounded-tr-full rounded-bl-full',
  put: 'rounded-[10px] rounded-tl-full rounded-br-full',
  patch: 'rounded-full',
  delete: 'rounded-[8px]',
  head: 'rounded-full',
  options: 'rounded-full',
  trace: 'rounded-full',
}

// Solid dot fills matching Akyuu's HTTP verb palette for compact sidebar rows
const METHOD_DOT_CLASSES: Record<HttpMethod, string> = {
  get: 'bg-secondary',
  post: 'bg-primary',
  put: 'bg-sleeve',
  patch: 'bg-tertiary',
  delete: 'bg-destructive',
  head: 'bg-muted-foreground/75',
  options: 'bg-muted-foreground/75',
  trace: 'bg-muted-foreground/75',
}

export function MethodDots({
  methods,
  className,
}: {
  methods: HttpMethod[]
  className?: string
}) {
  if (methods.length === 0) return null
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex shrink-0 items-center gap-1', className)}
    >
      {methods.map((method) => (
        <span
          key={method}
          className={cn(
            'size-2 rounded-full ring-1 ring-black/12 dark:ring-white/18',
            METHOD_DOT_CLASSES[method],
          )}
        />
      ))}
    </span>
  )
}

export function MethodBadge({
  method,
  compact = false,
  className,
}: {
  method: HttpMethod
  compact?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center border font-mono font-bold uppercase tracking-tight',
        compact ? 'px-1.5 py-0 text-[10px] leading-4' : 'px-2 py-0.5 text-[11px] leading-4',
        METHOD_CLASSES[method],
        METHOD_SHAPES[method],
        className,
      )}
    >
      {method}
    </span>
  )
}
