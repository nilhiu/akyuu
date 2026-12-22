import { cn } from 'cn'
import type { HttpMethod } from '@/lib/openapi'

const METHOD_CLASSES: Record<HttpMethod, string> = {
  get: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  post: 'border-blue-200 bg-blue-50 text-blue-800',
  put: 'border-amber-200 bg-amber-50 text-amber-800',
  patch: 'border-violet-200 bg-violet-50 text-violet-800',
  delete: 'border-red-200 bg-red-50 text-red-800',
  head: 'border-slate-200 bg-slate-100 text-slate-700',
  options: 'border-slate-200 bg-slate-100 text-slate-700',
  trace: 'border-slate-200 bg-slate-100 text-slate-700',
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
        'inline-flex shrink-0 items-center justify-center rounded border font-mono font-semibold uppercase',
        compact ? 'px-1 py-0 text-[10px] leading-4' : 'px-1.5 py-0.5 text-[11px] leading-4',
        METHOD_CLASSES[method],
        className,
      )}
    >
      {method}
    </span>
  )
}
