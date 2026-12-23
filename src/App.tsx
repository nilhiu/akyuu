import { useCallback, useEffect, useState } from 'react'
import {
  DragDropProvider,
  DragOverlay,
  useDragDropManager,
  type DragDropEventHandlers,
} from '@dnd-kit/react'
import { Boxes, Download, Plus, Redo2, Trash2, Undo2, Upload } from 'lucide-react'
import { CommitInput } from '@/components/CommitInput'
import { ExportDialog } from '@/components/ExportDialog'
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

export function App() {
  const doc = useDraftStore((s) => s.doc)
  const activeView = useDraftStore((s) => s.activeView)
  const selectedPath = useDraftStore((s) => s.selectedPath)
  const selectedMethod = useDraftStore((s) => s.selectedMethod)
  const selectedTemplate = useDraftStore((s) => s.selectedTemplate)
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
  const [importOpen, setImportOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('yaml')

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (exportOpen || importOpen) return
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
  }, [undo, redo, exportOpen, importOpen])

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

  const rawActivePathItem = selectedPath ? doc.paths[selectedPath] : undefined
  const activePathItem = isPlainRecord(rawActivePathItem) ? rawActivePathItem : undefined
  const isDraggingTemplate = draggingTemplate !== null

  return (
    <DragDropProvider onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <DragSafetyBridge onForceCancel={handleForceCancel} />

      <div className="flex min-h-screen flex-col bg-background text-foreground md:h-screen md:overflow-hidden">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight">Akyuu</h1>
              <Badge variant="outline" className="font-mono text-[10px]">
                OpenAPI {doc.openapi}
              </Badge>
            </div>
            <div className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
            <Input
              aria-label="API title"
              value={doc.info.title}
              placeholder="API Title"
              className="h-7 w-44 text-xs font-medium sm:w-52"
              onChange={(e) => setApiInfo({ title: e.target.value })}
              onBlur={flushTypingBatch}
            />
            <Input
              aria-label="API version"
              value={doc.info.version}
              placeholder="0.1.0"
              className="h-7 w-20 font-mono text-xs"
              onChange={(e) => setApiInfo({ version: e.target.value })}
              onBlur={flushTypingBatch}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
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
              variant="outline"
              size="sm"
              aria-label="Redo"
              disabled={!canRedo}
              onClick={redo}
            >
              <Redo2 className="size-3.5" />
              Redo
            </Button>
            <div className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                flushTypingBatch()
                setImportOpen(true)
              }}
            >
              <Upload className="size-3.5" />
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
              <Download className="size-3.5" />
              Export
            </Button>
          </div>
        </header>

        <RecoveryBanner />

        {/* Main workspace: Sidebar + Active Path Canvas (3 columns) or Template Editor */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <Sidebar />

          <main className="flex min-h-0 min-w-0 flex-1 flex-col">
            {activeView === 'template' &&
            selectedTemplate &&
            isPlainRecord(doc.components?.schemas?.[selectedTemplate]) ? (
              <TemplateEditor
                name={selectedTemplate}
                isDraggingTemplate={isDraggingTemplate}
              />
            ) : selectedPath && activePathItem ? (
              <>
                {/* Active Path header bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/20 px-4 py-2.5">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <CommitInput
                      key={selectedPath}
                      value={selectedPath}
                      ariaLabel="Active path"
                      placeholder="/users/{id}"
                      className="w-64 sm:w-80"
                      inputClassName="h-8 font-mono text-sm font-semibold"
                      onCommit={(next) => renamePath(selectedPath, next)}
                    />
                    <Input
                      aria-label="Path summary"
                      value={typeof activePathItem.summary === 'string' ? activePathItem.summary : ''}
                      placeholder="Path summary (optional)"
                      className="h-8 min-w-44 flex-1 text-xs"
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
                    className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => deletePath(selectedPath)}
                  >
                    <Trash2 className="size-3.5" />
                    Delete path
                  </Button>
                </div>

                {/* 3-column Path Canvas: Method | Request | Responses */}
                <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_minmax(0,1fr)]">
                  <MethodColumn path={selectedPath} selectedMethod={selectedMethod} />
                  <RequestColumn
                    path={selectedPath}
                    method={selectedMethod}
                    isDraggingTemplate={isDraggingTemplate}
                  />
                  <ResponsesColumn
                    path={selectedPath}
                    method={selectedMethod}
                    isDraggingTemplate={isDraggingTemplate}
                  />
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                <p className="text-sm font-medium">No API path selected</p>
                <p className="max-w-sm text-xs text-muted-foreground">
                  Create a path to open its 3-column Method, Request, and Responses canvas.
                </p>
                <Button type="button" onClick={() => addPath('/users')}>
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
              className="pointer-events-none flex items-center gap-2 rounded-md border border-primary bg-card px-3 py-1.5 font-mono text-xs font-semibold text-foreground shadow-lg"
            >
              <Boxes className="size-3.5 text-primary" />
              <span>{data.templateName}</span>
              <span className="text-[10px] font-normal text-muted-foreground">$ref</span>
            </div>
          )
        }}
      </DragOverlay>

      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} />}

      {exportOpen && (
        <ExportDialog
          format={exportFormat}
          onFormatChange={setExportFormat}
          onClose={() => setExportOpen(false)}
        />
      )}
    </DragDropProvider>
  )
}
