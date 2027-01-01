import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react'
import { cn } from 'cn'
import { AlertTriangle, Check, Copy, Download, Upload, X } from 'lucide-react'
import { ShapeBadge } from '@/components/ExpressiveShape'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  downloadSerializedSpec,
  serializeSpec,
  type ExportFormat,
  type SerializedSpec,
} from '@/lib/exportSpec'
import type { OpenApiDocument } from '@/lib/openapi'
import { useDraftStore } from '@/lib/store'

type SerializeOutcome =
  | { ok: true; spec: SerializedSpec; lineCount: number }
  | { ok: false; error: string }

function countLines(content: string): number {
  const trimmed = content.trimEnd()
  if (trimmed.length === 0) return 0
  let count = 1
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed.charCodeAt(i) === 10) count += 1
  }
  return count
}

function runSerialize(doc: OpenApiDocument, format: ExportFormat): SerializeOutcome {
  try {
    const spec = serializeSpec(doc, format)
    return { ok: true, spec, lineCount: countLines(spec.content) }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

function isLargeDocument(doc: OpenApiDocument): boolean {
  const pathCount = Object.keys(doc.paths).length
  const schemaCount = doc.components?.schemas ? Object.keys(doc.components.schemas).length : 0
  return pathCount > 25 || schemaCount > 25
}

export function ExportDialog({
  format,
  onFormatChange,
  onClose,
}: {
  format: ExportFormat
  onFormatChange: (next: ExportFormat) => void
  onClose: () => void
}) {
  const doc = useDraftStore((s) => s.doc)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const previewRef = useRef<HTMLTextAreaElement>(null)
  const copyTimerRef = useRef<number | null>(null)
  const titleId = useId()

  const [copied, setCopied] = useState(false)
  const [copyNotice, setCopyNotice] = useState<string | null>(null)

  const largeDoc = isLargeDocument(doc)
  const [serializedCache, setSerializedCache] = useState<{
    doc: OpenApiDocument
    byFormat: Partial<Record<ExportFormat, SerializeOutcome>>
  }>({ doc, byFormat: {} })

  const activeCache = serializedCache.doc === doc ? serializedCache.byFormat : {}
  const cachedOutcome = activeCache[format]
  // Small specs serialize synchronously (zero flash); large specs open the dialog first, then serialize on the next frame
  const syncOutcome = useMemo<SerializeOutcome | null>(
    () => (largeDoc ? null : runSerialize(doc, format)),
    [doc, format, largeDoc],
  )
  const outcome: SerializeOutcome | null = cachedOutcome ?? syncOutcome

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) {
      dialog.showModal()
    }
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
        copyTimerRef.current = null
      }
      if (dialog.open) {
        dialog.close()
      }
    }
  }, [])

  useEffect(() => {
    if (outcome !== null) return
    let timerId: number | null = null
    const rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        const next = runSerialize(doc, format)
        setSerializedCache((prev) => ({
          doc,
          byFormat: prev.doc === doc ? { ...prev.byFormat, [format]: next } : { [format]: next },
        }))
      }, 0)
    })
    return () => {
      window.cancelAnimationFrame(rafId)
      if (timerId !== null) window.clearTimeout(timerId)
    }
  }, [doc, format, outcome])

  const clearCopyFeedback = () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
    setCopied(false)
    setCopyNotice(null)
  }

  const handleFormatChange = (next: ExportFormat) => {
    if (next === format) return
    clearCopyFeedback()
    onFormatChange(next)
  }

  const handleCopy = async () => {
    if (!outcome?.ok) return
    clearCopyFeedback()
    try {
      await navigator.clipboard.writeText(outcome.spec.content)
      setCopied(true)
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false)
        copyTimerRef.current = null
      }, 1800)
    } catch {
      setCopyNotice(
        'Clipboard unavailable. Press Ctrl+C / Cmd+C to copy the selected specification.',
      )
      previewRef.current?.focus()
      previewRef.current?.select()
    }
  }

  const handleDownload = () => {
    if (!outcome?.ok) return
    downloadSerializedSpec(outcome.spec)
  }

  const handleBackdropClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  const lineCount = outcome?.ok ? outcome.lineCount : 0

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClick={handleBackdropClick}
      onClose={() => {
        // Guard against StrictMode remount where a stale cleanup close event fires while open
        if (dialogRef.current && !dialogRef.current.open) {
          onClose()
        }
      }}
      className="m-auto w-[min(48rem,calc(100vw-2rem))] max-h-[85vh] overflow-hidden rounded-[32px] border border-border/80 bg-surface-lowest p-0 text-foreground shadow-2xl backdrop:bg-[#190f2e]/50"
    >
      <div className="flex max-h-[85vh] flex-col">
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-border/70 bg-surface-low/75 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <ShapeBadge shape="cookie12" tone="primary" size="md" interactive>
              <Upload className="size-3.5" aria-hidden="true" />
            </ShapeBadge>
            <h2 id={titleId} className="font-expressive text-base font-extrabold tracking-tight">
              Export OpenAPI
            </h2>
            <Badge variant="sleeve" className="font-mono text-[10px]">
              OpenAPI {doc.openapi}
            </Badge>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Close export dialog"
            className="text-muted-foreground hover:text-foreground"
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </header>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-surface-low/45 px-5 py-3">
          {/* M3 Expressive Connected Button Group for format */}
          <div data-slot="button-group" role="group" aria-label="Export format">
            {(['yaml', 'json'] as const).map((option) => {
              const active = format === option
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleFormatChange(option)}
                  className={cn(
                    'm3-morph-button font-expressive h-8 px-3.5 text-xs font-bold uppercase outline-none focus-visible:ring-3 focus-visible:ring-ring/45',
                    active
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'bg-primary-container/65 text-on-primary-container hover:bg-primary-container',
                  )}
                >
                  {option}
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={copied ? 'secondary' : 'outline'}
              size="sm"
              disabled={!outcome?.ok}
              onClick={handleCopy}
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={!outcome?.ok}
              onClick={handleDownload}
            >
              <Download className="size-3.5" />
              Download
            </Button>
          </div>
        </div>

        {/* Preview body */}
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden p-5">
          {copyNotice && (
            <p
              role="status"
              className="flex items-center gap-2 rounded-2xl border border-sleeve/50 bg-sleeve-container px-3 py-2 text-xs text-on-sleeve-container"
            >
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>{copyNotice}</span>
            </p>
          )}

          {outcome === null ? (
            <div
              role="status"
              className="flex h-[52vh] min-h-64 w-full items-center justify-center rounded-[20px] border border-code-border bg-code-surface text-xs text-muted-foreground"
            >
              Preparing {format.toUpperCase()} export…
            </div>
          ) : outcome.ok ? (
            <textarea
              ref={previewRef}
              readOnly
              spellCheck={false}
              wrap="off"
              aria-label="Exported OpenAPI specification"
              value={outcome.spec.content}
              className="h-[52vh] min-h-64 w-full resize-none overflow-auto rounded-[20px] border border-code-border bg-code-surface p-3.5 font-mono text-xs leading-relaxed text-foreground outline-none [contain:strict] focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/35"
            />
          ) : (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[20px] border border-destructive/45 bg-destructive-container p-3.5 text-xs text-on-destructive-container"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-semibold">Could not serialize specification</p>
                <p className="mt-0.5 font-mono text-[11px]">{outcome.error}</p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-surface-low/55 px-5 py-3">
          <span className="truncate font-mono text-xs text-muted-foreground">
            {outcome === null
              ? `Preparing ${format.toUpperCase()}…`
              : outcome.ok
                ? `${outcome.spec.filename} · ${lineCount} ${lineCount === 1 ? 'line' : 'lines'}`
                : 'Export unavailable'}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </footer>
      </div>
    </dialog>
  )
}
