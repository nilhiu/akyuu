import { useMemo, useState } from 'react'
import { cn } from 'cn'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { HIGHLIGHT_TOKEN_CLASSES, tokenizeYamlLines } from '@/lib/yamlHighlight'

const DEFAULT_MAX_LINES = 8

export function ExpandableYamlPreview({
  yaml,
  maxLines = DEFAULT_MAX_LINES,
  emptyText = 'Template has no schema yet.',
  className,
}: {
  yaml: string
  maxLines?: number
  emptyText?: string
  className?: string
}) {
  const [expanded, setExpanded] = useState(false)

  const trimmed = yaml.replace(/\n$/, '')
  const lines = useMemo(() => (trimmed.length === 0 ? [] : trimmed.split('\n')), [trimmed])
  const isOverflowing = lines.length > maxLines
  const hiddenCount = lines.length - maxLines
  const displayedText =
    !isOverflowing || expanded ? trimmed : lines.slice(0, maxLines).join('\n')
  const highlightedLines = useMemo(() => tokenizeYamlLines(displayedText), [displayedText])

  if (trimmed.length === 0) {
    return (
      <div className={cn('rounded-2xl border border-code-border bg-code-surface p-2.5', className)}>
        <p className="text-[11px] text-muted-foreground">{emptyText}</p>
      </div>
    )
  }

  return (
    <div className={cn('rounded-2xl border border-code-border bg-code-surface p-2.5', className)}>
      <div className="relative">
        <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-foreground">
          {highlightedLines.map((tokens, lineIdx) => (
            <span key={lineIdx} className="block">
              {tokens.length === 0
                ? ' '
                : tokens.map((token, tokenIdx) => (
                    <span key={tokenIdx} className={HIGHLIGHT_TOKEN_CLASSES[token.kind]}>
                      {token.text}
                    </span>
                  ))}
            </span>
          ))}
        </pre>
        {isOverflowing && !expanded && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-code-surface via-code-surface/75 to-transparent"
          />
        )}
      </div>

      {isOverflowing && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="m3-morph-button font-expressive mt-2 inline-flex w-full items-center justify-center gap-1 rounded-[16px] bg-surface-low px-2.5 py-1 text-[11px] font-semibold text-on-primary-container hover:bg-primary-container/70 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          {expanded ? (
            <>
              <ChevronUp className="size-3" aria-hidden="true" />
              Show less
            </>
          ) : (
            <>
              <ChevronDown className="size-3" aria-hidden="true" />
              Show {hiddenCount} more {hiddenCount === 1 ? 'line' : 'lines'}
            </>
          )}
        </button>
      )}
    </div>
  )
}
