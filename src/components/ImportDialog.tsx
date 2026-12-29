import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type MouseEvent,
} from 'react'
import { cn } from 'cn'
import { AlertTriangle, Download, FileText, Info, Upload, X } from 'lucide-react'
import { ShapeBadge } from '@/components/ExpressiveShape'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  MAX_IMPORT_FILE_BYTES,
  parseImportedSpec,
  type ParseImportResult,
} from '@/lib/importSpec'
import { useDraftStore } from '@/lib/store'

const IMPORT_PLACEHOLDER = `openapi: 3.1.0
info:
  title: Petstore API
  version: 1.0.0
paths:
  /pets:
    get:
      summary: List pets
      responses:
        '200':
          description: OK`

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

function hasDraggedFiles(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false
  return Array.from(dataTransfer.types).includes('Files')
}

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const importDocument = useDraftStore((s) => s.importDocument)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)
  const mountedRef = useRef(true)
  const titleId = useId()

  const [rawText, setRawText] = useState('')
  const [sourceFile, setSourceFile] = useState<{ name: string; size: number } | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)

  useEffect(() => {
    mountedRef.current = true
    const dialog = dialogRef.current
    if (dialog && !dialog.open) {
      dialog.showModal()
    }

    const clearDragState = () => {
      dragDepthRef.current = 0
      setIsDragOver(false)
    }
    window.addEventListener('blur', clearDragState)
    window.addEventListener('dragend', clearDragState)

    return () => {
      mountedRef.current = false
      window.removeEventListener('blur', clearDragState)
      window.removeEventListener('dragend', clearDragState)
      if (dialog?.open) {
        dialog.close()
      }
    }
  }, [])

  const deferredRawText = useDeferredValue(rawText)
  const isParseStale = deferredRawText !== rawText

  const parsed = useMemo<ParseImportResult | null>(() => {
    if (fileError || deferredRawText.trim().length === 0) return null
    return parseImportedSpec(deferredRawText)
  }, [deferredRawText, fileError])

  const loadFile = async (file: File) => {
    setFileError(null)
    setSourceFile({ name: file.name, size: file.size })

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setRawText('')
      setFileError('File is too large to import (limit 10 MB).')
      return
    }

    try {
      const text = await file.text()
      if (!mountedRef.current) return
      setRawText(text)
    } catch (err) {
      if (!mountedRef.current) return
      setRawText('')
      setFileError(err instanceof Error ? err.message : 'Could not read selected file.')
    }
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Reset value so picking the same file again after editing still triggers onChange
    e.target.value = ''
    if (file) {
      void loadFile(file)
    }
  }

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return
    e.preventDefault()
    dragDepthRef.current += 1
    setIsDragOver(true)
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return
    e.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragOver(false)
    }
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepthRef.current = 0
    setIsDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file) {
      void loadFile(file)
    }
  }

  const handleClear = () => {
    setRawText('')
    setSourceFile(null)
    setFileError(null)
  }

  const handleImport = () => {
    if (fileError || isParseStale || !parsed || !parsed.ok) return
    importDocument(parsed.doc)
    onClose()
  }

  const handleBackdropClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  const canImport = Boolean(!fileError && !isParseStale && parsed && parsed.ok)
  const hasAnyInput = rawText.length > 0 || sourceFile !== null || fileError !== null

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
      className="m-auto w-[min(48rem,calc(100vw-2rem))] max-h-[85vh] overflow-hidden rounded-[32px] border border-border/80 bg-surface-lowest p-0 text-foreground shadow-2xl backdrop:bg-[#190f2e]/45 backdrop:backdrop-blur-[2px]"
    >
      <div
        className={cn(
          'flex max-h-[85vh] flex-col transition-colors',
          isDragOver && 'bg-secondary-container/35 ring-2 ring-inset ring-secondary/60',
        )}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-border/70 bg-surface-low/75 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <ShapeBadge shape="cookie12" tone="secondary" size="md" interactive>
              <Download className="size-3.5" aria-hidden="true" />
            </ShapeBadge>
            <h2 id={titleId} className="font-expressive text-base font-extrabold tracking-tight">
              Import OpenAPI
            </h2>
            <Badge variant="tertiary" className="font-mono text-[10px]">
              YAML / JSON
            </Badge>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Close import dialog"
            className="text-muted-foreground hover:text-foreground"
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </header>

        {/* File picker bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-surface-low/45 px-5 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              aria-label="Choose OpenAPI file"
              accept=".yaml,.yml,.json,application/json,application/yaml,application/x-yaml,text/yaml,text/plain"
              className="sr-only"
              onChange={handleFileChange}
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="size-3.5" />
              Choose file
            </Button>

            {sourceFile ? (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-surface-lowest px-3 py-1 font-mono text-xs text-foreground">
                <FileText className="size-3.5 shrink-0 text-secondary" />
                <span className="truncate">{sourceFile.name}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  · {formatByteSize(sourceFile.size)}
                </span>
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                or drop a <code className="font-mono">.yaml</code>,{' '}
                <code className="font-mono">.yml</code>, or{' '}
                <code className="font-mono">.json</code> file here, or paste below
              </span>
            )}
          </div>

          {hasAnyInput && (
            <Button type="button" variant="ghost" size="sm" onClick={handleClear}>
              Clear
            </Button>
          )}
        </div>

        {/* Paste / drop body */}
        <div
          aria-label="Import drop zone"
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5"
        >
          {isDragOver && (
            <div
              role="status"
              className="rounded-2xl border-2 border-dashed border-secondary bg-secondary-container/75 px-3 py-2.5 text-center text-xs font-semibold text-on-secondary-container"
            >
              Drop file to load OpenAPI specification
            </div>
          )}

          <textarea
            aria-label="OpenAPI specification to import"
            aria-invalid={Boolean(fileError || (parsed && !parsed.ok)) || undefined}
            value={rawText}
            placeholder={IMPORT_PLACEHOLDER}
            spellCheck={false}
            wrap="off"
            onChange={(e) => {
              setFileError(null)
              setRawText(e.target.value)
            }}
            className="h-[42vh] min-h-56 w-full resize-none overflow-auto rounded-[20px] border border-code-border bg-code-surface p-3.5 font-mono text-xs leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/35"
          />

          {fileError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[20px] border border-destructive/45 bg-destructive-container p-3.5 text-xs text-on-destructive-container"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-semibold">Could not load file</p>
                <p className="mt-0.5">{fileError}</p>
              </div>
            </div>
          ) : parsed && !parsed.ok ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[20px] border border-destructive/45 bg-destructive-container p-3.5 text-xs text-on-destructive-container"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-semibold">Could not import specification</p>
                <p className="mt-0.5 font-mono text-[11px]">{parsed.error}</p>
              </div>
            </div>
          ) : parsed && parsed.ok ? (
            <div className="space-y-2">
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] border border-secondary/35 bg-secondary-container/45 px-3.5 py-2.5 text-xs"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="truncate font-semibold text-foreground">
                    {parsed.summary.title || 'Untitled API'}
                  </span>
                  {parsed.summary.version && (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {parsed.summary.version}
                    </span>
                  )}
                  <Badge variant="tonal" className="font-mono text-[10px] uppercase">
                    {parsed.summary.format}
                  </Badge>
                  <Badge variant="sleeve" className="font-mono text-[10px]">
                    OpenAPI {parsed.summary.openapi}
                  </Badge>
                </div>
                <span className="text-[11px] font-medium text-muted-foreground">
                  {pluralize(parsed.summary.pathCount, 'path')} ·{' '}
                  {pluralize(parsed.summary.operationCount, 'operation')} ·{' '}
                  {pluralize(parsed.summary.templateCount, 'template')}
                </span>
              </div>

              {parsed.notices.length > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-[20px] border border-sleeve/50 bg-sleeve-container/75 px-3.5 py-2.5 text-xs text-on-sleeve-container"
                >
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                  <ul className="space-y-0.5">
                    {parsed.notices.map((notice) => (
                      <li key={notice}>{notice}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-surface-low/55 px-5 py-3">
          <span className="text-xs text-muted-foreground">
            Replaces the current draft. Undo restores your previous draft.
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={!canImport}
              onClick={handleImport}
            >
              <Download className="size-3.5" />
              Import
            </Button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
