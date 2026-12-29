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

// Soft pastel dots matching each verb's badge container in Light mode and glowing pastel tones in Dark mode
const METHOD_DOT_CLASSES: Record<HttpMethod, string> = {
  get: 'border-secondary/45 bg-secondary-container dark:border-secondary/35 dark:bg-secondary/85',
  post: 'border-primary/45 bg-primary-container dark:border-primary/35 dark:bg-primary/85',
  put: 'border-sleeve/50 bg-sleeve-container dark:border-sleeve/35 dark:bg-sleeve/85',
  patch: 'border-tertiary/45 bg-tertiary-container dark:border-tertiary/35 dark:bg-tertiary/85',
  delete: 'border-destructive/45 bg-destructive-container dark:border-destructive/35 dark:bg-destructive/85',
  head: 'border-border bg-surface-high dark:border-border dark:bg-muted-foreground/70',
  options: 'border-border bg-surface-high dark:border-border dark:bg-muted-foreground/70',
  trace: 'border-border bg-surface-high dark:border-border dark:bg-muted-foreground/70',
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
            'size-[9px] rounded-full border',
            METHOD_DOT_CLASSES[method],
          )}
        />
      ))}
    </span>
  )
}

// Powerlevel10k-style chained half-pill ribbon matching the hovered path pill's exact height & curve
export function MethodRibbon({
  methods,
  height,
  curveRadius,
  className,
}: {
  methods: HttpMethod[]
  height: number
  curveRadius: number
  className?: string
}) {
  if (methods.length === 0) return null
  const overlap = Math.round(curveRadius)
  return (
    <div className={cn('inline-flex items-center drop-shadow-sm', className)}>
      {methods.map((method, index) => (
        <span
          key={method}
          style={{
            height,
            zIndex: methods.length - index,
            marginLeft: index === 0 ? 0 : -overlap,
            paddingLeft: overlap + (index === 0 ? 6 : 8),
            paddingRight: 11,
          }}
          className={cn(
            'relative inline-flex shrink-0 items-center justify-center rounded-l-none rounded-r-full border-y border-r font-mono text-[11px] leading-none font-bold tracking-tight uppercase',
            index < methods.length - 1 && 'shadow-[2px_0_5px_-1px_rgba(0,0,0,0.16)]',
            METHOD_CLASSES[method],
          )}
        >
          {method}
        </span>
      ))}
    </div>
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
