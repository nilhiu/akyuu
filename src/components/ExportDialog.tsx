import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react'
import { cn } from 'cn'
import { AlertTriangle, Check, Copy, Download, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  downloadSerializedSpec,
  serializeSpec,
  type ExportFormat,
  type SerializedSpec,
} from '@/lib/exportSpec'
import { useDraftStore } from '@/lib/store'

type SerializeOutcome =
  | { ok: true; spec: SerializedSpec }
  | { ok: false; error: string }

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

  const outcome = useMemo<SerializeOutcome>(() => {
    try {
      return { ok: true, spec: serializeSpec(doc, format) }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }, [doc, format])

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
    if (!outcome.ok) return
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
    if (!outcome.ok) return
    downloadSerializedSpec(outcome.spec)
  }

  const handleBackdropClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  const lineCount = outcome.ok
    ? outcome.spec.content.trimEnd().split('\n').length
    : 0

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
      className="m-auto w-[min(48rem,calc(100vw-2rem))] max-h-[85vh] overflow-hidden rounded-xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/40"
    >
      <div className="flex max-h-[85vh] flex-col">
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <h2 id={titleId} className="text-sm font-semibold tracking-tight">
              Export OpenAPI
            </h2>
            <Badge variant="outline" className="font-mono text-[10px]">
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/20 px-4 py-2.5">
          <div
            role="group"
            aria-label="Export format"
            className="inline-flex rounded-lg border border-border bg-muted p-0.5"
          >
            {(['yaml', 'json'] as const).map((option) => {
              const active = format === option
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleFormatChange(option)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium uppercase transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                    active
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {option}
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!outcome.ok}
              onClick={handleCopy}
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={!outcome.ok}
              onClick={handleDownload}
            >
              <Download className="size-3.5" />
              Download
            </Button>
          </div>
        </div>

        {/* Preview body */}
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-4">
          {copyNotice && (
            <p
              role="status"
              className="flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50/80 px-2.5 py-1.5 text-xs text-amber-950"
            >
              <AlertTriangle className="size-3.5 shrink-0 text-amber-700" />
              <span>{copyNotice}</span>
            </p>
          )}

          {outcome.ok ? (
            <textarea
              ref={previewRef}
              readOnly
              spellCheck={false}
              wrap="off"
              aria-label="Exported OpenAPI specification"
              value={outcome.spec.content}
              className="h-[52vh] min-h-56 w-full flex-1 resize-none overflow-auto rounded-lg border border-border bg-muted/25 p-3 font-mono text-xs leading-relaxed text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          ) : (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-medium">Could not serialize specification</p>
                <p className="mt-0.5 font-mono text-[11px]">{outcome.error}</p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-4 py-2.5">
          <span className="truncate font-mono text-xs text-muted-foreground">
            {outcome.ok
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
