import { useCallback, useEffect, useState } from 'react'
import {
  DragDropProvider,
  DragOverlay,
  useDragDropManager,
  type DragDropEventHandlers,
} from '@dnd-kit/react'
import {
  Boxes,
  Download,
  Moon,
  Plus,
  Redo2,
  Route,
  Sun,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react'
import { CommitInput } from '@/components/CommitInput'
import { ExportDialog } from '@/components/ExportDialog'
import { ShapeBackdrop, ShapeBadge } from '@/components/ExpressiveShape'
import { ImportDialog } from '@/components/ImportDialog'
import { MethodColumn } from '@/components/MethodColumn'
import { RecoveryBanner } from '@/components/RecoveryBanner'
import { RequestColumn } from '@/components/RequestColumn'
import { ResponsesColumn } from '@/components/ResponsesColumn'
import { Sidebar } from '@/components/Sidebar'
import { TemplateEditor } from '@/components/TemplateEditor'
import { isCanvasDropData, isTemplateDragData } from '@/components/dnd'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ExportFormat } from '@/lib/exportSpec'
import { isPlainRecord } from '@/lib/openapi'
import { useDraftStore, useDraftTemporal } from '@/lib/store'
import { applyTheme, persistTheme, readStoredTheme, type ThemeMode } from '@/lib/theme'

function DragSafetyBridge({ onForceCancel }: { onForceCancel: () => void }) {
  const manager = useDragDropManager()

  useEffect(() => {
    const cancelOnBlur = () => {
      if (manager && !manager.dragOperation.status.idle) {
        manager.actions.stop({ canceled: true })
        onForceCancel()
      }
    }
    window.addEventListener('blur', cancelOnBlur)
    return () => window.removeEventListener('blur', cancelOnBlur)
  }, [manager, onForceCancel])

  return null
}

function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeMode>(() => readStoredTheme())

  useEffect(() => {
    applyTheme(theme)
    persistTheme(theme)
  }, [theme])

  const handleToggle = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark'
    applyTheme(next)
    persistTheme(next)
    setTheme(next)
  }

  return (
    <button
      type="button"
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      aria-pressed={theme === 'dark'}
      title={theme === 'dark' ? 'Switch to Akyuu Light' : 'Switch to Akyuu Dark'}
      onClick={handleToggle}
      className="m3-spring inline-flex size-9 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <ShapeBadge
        shape={theme === 'dark' ? 'clover4' : 'sunny'}
        tone={theme === 'dark' ? 'primary' : 'sleeve'}
        size="lg"
        interactive
        shapeClassName={
          theme === 'dark'
            ? 'm3-spring rotate-12 transition-transform duration-500'
            : 'm3-spring rotate-0 transition-transform duration-500'
        }
      >
        {theme === 'dark' ? <Moon className="size-4" /> : <Sun className="size-4" />}
      </ShapeBadge>
    </button>
  )
}

function ImportExportControls() {
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)
  const [importOpen, setImportOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('yaml')

  return (
    <>
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            flushTypingBatch()
            setImportOpen(true)
          }}
        >
          <Download className="size-3.5" />
          Import
        </Button>
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={() => {
            flushTypingBatch()
            setExportOpen(true)
          }}
        >
          <Upload className="size-3.5" />
          Export
        </Button>
      </div>

      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} />}

      {exportOpen && (
        <ExportDialog
          format={exportFormat}
          onFormatChange={setExportFormat}
          onClose={() => setExportOpen(false)}
        />
      )}
    </>
  )
}

export function App() {
  const openapi = useDraftStore((s) => s.doc.openapi)
  const apiTitle = useDraftStore((s) => s.doc.info.title)
  const apiVersion = useDraftStore((s) => s.doc.info.version)
  const activeView = useDraftStore((s) => s.activeView)
  const selectedPath = useDraftStore((s) => s.selectedPath)
  const selectedMethod = useDraftStore((s) => s.selectedMethod)
  const selectedTemplate = useDraftStore((s) => s.selectedTemplate)
  const hasSelectedPath = useDraftStore((s) =>
    Boolean(s.selectedPath && isPlainRecord(s.doc.paths[s.selectedPath])),
  )
  const selectedPathSummary = useDraftStore((s) => {
    const item = s.selectedPath ? s.doc.paths[s.selectedPath] : undefined
    return isPlainRecord(item) && typeof item.summary === 'string' ? item.summary : ''
  })
  const hasSelectedTemplate = useDraftStore((s) =>
    Boolean(s.selectedTemplate && isPlainRecord(s.doc.components?.schemas?.[s.selectedTemplate])),
  )
  const setApiInfo = useDraftStore((s) => s.setApiInfo)
  const addPath = useDraftStore((s) => s.addPath)
  const renamePath = useDraftStore((s) => s.renamePath)
  const updatePathMeta = useDraftStore((s) => s.updatePathMeta)
  const deletePath = useDraftStore((s) => s.deletePath)
  const linkSchemaRef = useDraftStore((s) => s.linkSchemaRef)
  const insertSchemaRefField = useDraftStore((s) => s.insertSchemaRefField)
  const pauseHistoryForDrag = useDraftStore((s) => s.pauseHistoryForDrag)
  const resumeHistoryAfterDrag = useDraftStore((s) => s.resumeHistoryAfterDrag)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)
  const undo = useDraftStore((s) => s.undo)
  const redo = useDraftStore((s) => s.redo)

  const canUndo = useDraftTemporal((s) => s.pastStates.length > 0)
  const canRedo = useDraftTemporal((s) => s.futureStates.length > 0)

  const [draggingTemplate, setDraggingTemplate] = useState<string | null>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      const target = event.target as HTMLElement | null
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (isEditable) return

      const mod = event.metaKey || event.ctrlKey
      if (!mod) return
      const key = event.key.toLowerCase()
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault()
        undo()
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo, redo])

  const handleDragStart: DragDropEventHandlers['onDragStart'] = (event) => {
    const data = event.operation.source?.data
    if (!isTemplateDragData(data)) return
    setDraggingTemplate(data.templateName)
    pauseHistoryForDrag()
  }

  const handleDragEnd: DragDropEventHandlers['onDragEnd'] = (event) => {
    setDraggingTemplate(null)
    resumeHistoryAfterDrag()

    if (event.canceled) return
    const sourceData = event.operation.source?.data
    const targetData = event.operation.target?.data
    if (!isTemplateDragData(sourceData) || !isCanvasDropData(targetData)) return

    if (targetData.kind === 'schema-body') {
      linkSchemaRef(targetData.owner, sourceData.templateName)
    } else if (targetData.kind === 'schema-yaml-insert') {
      insertSchemaRefField(targetData.owner, sourceData.templateName)
    }
  }

  const handleForceCancel = useCallback(() => {
    setDraggingTemplate(null)
    resumeHistoryAfterDrag()
  }, [resumeHistoryAfterDrag])

  const isDraggingTemplate = draggingTemplate !== null
  const activeOperationKey = `${selectedPath ?? ''}:${selectedMethod ?? ''}`

  return (
    <DragDropProvider onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <DragSafetyBridge onForceCancel={handleForceCancel} />

      <div className="flex min-h-screen flex-col bg-background text-foreground md:h-screen md:overflow-hidden">
        {/* Expressive floating top app bar */}
        <header className="mx-2.5 mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-[26px] border border-border/80 bg-surface-lowest/95 px-3.5 py-2 shadow-xs lg:mx-3 lg:mt-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <h1 className="font-expressive text-lg font-extrabold tracking-tight text-foreground">
                Akyuu
              </h1>
              <Badge variant="sleeve" className="gap-1 px-2 py-0.5 font-mono text-[10px]">
                <ShapeBackdrop shape="cookie12" className="size-3 text-sleeve" />
                <span>OpenAPI {openapi}</span>
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-full border border-border/70 bg-surface-low p-1">
              <Input
                aria-label="API title"
                value={apiTitle}
                placeholder="API Title"
                className="h-7 w-40 rounded-full border-transparent bg-surface-lowest px-3 text-xs font-medium shadow-2xs sm:w-52"
                onChange={(e) => setApiInfo({ title: e.target.value })}
                onBlur={flushTypingBatch}
              />
              <Input
                aria-label="API version"
                value={apiVersion}
                placeholder="0.1.0"
                className="h-7 w-20 rounded-full border-transparent bg-surface-lowest px-2.5 font-mono text-xs shadow-2xs"
                onChange={(e) => setApiInfo({ version: e.target.value })}
                onBlur={flushTypingBatch}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Shape-morphing Akyuu Light / Dark toggle (isolated so toggling theme never re-renders the workspace) */}
            <ThemeToggle />

            {/* M3 Expressive Connected Button Group for Undo / Redo */}
            <div data-slot="button-group" role="group" aria-label="History controls">
              <Button
                type="button"
                variant="tonal"
                size="sm"
                aria-label="Undo"
                disabled={!canUndo}
                onClick={undo}
              >
                <Undo2 className="size-3.5" />
                Undo
              </Button>
              <Button
                type="button"
                variant="tonal"
                size="sm"
                aria-label="Redo"
                disabled={!canRedo}
                onClick={redo}
              >
                <Redo2 className="size-3.5" />
                Redo
              </Button>
            </div>

            <ImportExportControls />
          </div>
        </header>

        <RecoveryBanner />

        {/* Main workspace: Rounded Sidebar + Active Path Canvas (3 tonal column shells) or Template Editor */}
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-2.5 md:flex-row lg:gap-3 lg:p-3">
          <Sidebar />

          <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 lg:gap-3">
            {activeView === 'template' && selectedTemplate && hasSelectedTemplate ? (
              <TemplateEditor
                key={selectedTemplate}
                name={selectedTemplate}
                isDraggingTemplate={isDraggingTemplate}
              />
            ) : selectedPath && hasSelectedPath ? (
              <>
                {/* Active Path expressive header pill bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[24px] border border-border/80 bg-surface-lowest px-3.5 py-2 shadow-xs">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <ShapeBadge shape="puffyDiamond" tone="tertiary" size="md" interactive>
                      <Route className="size-3.5" />
                    </ShapeBadge>
                    <CommitInput
                      key={selectedPath}
                      value={selectedPath}
                      ariaLabel="Active path"
                      placeholder="/users/{id}"
                      className="w-60 sm:w-80"
                      inputClassName="h-8 rounded-full bg-surface-low/80 px-3.5 font-mono text-sm font-bold"
                      onCommit={(next) => renamePath(selectedPath, next)}
                    />
                    <Input
                      aria-label="Path summary"
                      value={selectedPathSummary}
                      placeholder="Path summary (optional)"
                      className="h-8 min-w-44 flex-1 rounded-full bg-surface-low/55 px-3.5 text-xs"
                      onChange={(e) =>
                        updatePathMeta(selectedPath, { summary: e.target.value })
                      }
                      onBlur={flushTypingBatch}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete active path ${selectedPath}`}
                    className="text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
                    onClick={() => deletePath(selectedPath)}
                  >
                    <Trash2 className="size-3.5" />
                    Delete path
                  </Button>
                </div>

                {/* 3-column Path Canvas: Method | Request | Responses */}
                <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-[252px_minmax(0,1fr)_minmax(0,1fr)] lg:gap-3">
                  <MethodColumn path={selectedPath} selectedMethod={selectedMethod} />
                  <RequestColumn
                    key={`req:${activeOperationKey}`}
                    path={selectedPath}
                    method={selectedMethod}
                    isDraggingTemplate={isDraggingTemplate}
                  />
                  <ResponsesColumn
                    key={`res:${activeOperationKey}`}
                    path={selectedPath}
                    method={selectedMethod}
                    isDraggingTemplate={isDraggingTemplate}
                  />
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-[28px] border border-border/80 bg-surface-lowest/95 p-8 text-center shadow-xs">
                <div className="space-y-1">
                  <p className="font-expressive text-base font-bold text-foreground">
                    No API path selected
                  </p>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    Create a path to open its 3-column Method, Request, and Responses canvas.
                  </p>
                </div>
                <Button type="button" size="lg" onClick={() => addPath('/users')}>
                  <Plus className="size-4" />
                  New path
                </Button>
              </div>
            )}
          </main>
        </div>
      </div>

      <DragOverlay dropAnimation={null}>
        {(source) => {
          const data = source.data
          if (!isTemplateDragData(data)) return null
          return (
            <div
              role="status"
              aria-label={`Dragging template ${data.templateName}`}
              className="pointer-events-none flex w-fit items-center gap-2 rounded-full border-2 border-primary bg-primary-container py-1.5 pr-2 pl-1.5 font-mono text-xs font-bold text-on-primary-container shadow-xl"
            >
              <ShapeBadge shape="flower" tone="tertiary" size="sm">
                <Boxes className="size-3.5" />
              </ShapeBadge>
              <span>{data.templateName}</span>
              <ShapeBadge shape="cookie6" tone="sleeve" size="sm" className="font-mono text-[9px]">
                $ref
              </ShapeBadge>
            </div>
          )
        }}
      </DragOverlay>
    </DragDropProvider>
  )
}
