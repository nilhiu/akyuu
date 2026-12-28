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
