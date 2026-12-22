import { useDraggable } from '@dnd-kit/react'
import { cn } from 'cn'
import { Boxes, GripVertical, Pencil, Plus, Route, Trash2 } from 'lucide-react'
import { MethodBadge } from '@/components/MethodBadge'
import { TEMPLATE_DRAG_TYPE, type TemplateDragData } from '@/components/dnd'
import { Button } from '@/components/ui/button'
import { findSchemaRefUsages, getPathMethods } from '@/lib/openapi'
import { describeSchemaBrief } from '@/lib/schemaYaml'
import { useDraftStore } from '@/lib/store'

function DraggableTemplateItem({
  name,
  schemaBrief,
  usageCount,
  isSelected,
  onEdit,
  onDelete,
}: {
  name: string
  schemaBrief: string
  usageCount: number
  isSelected: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const dragData: TemplateDragData = {
    kind: 'schema-template',
    templateName: name,
  }
  const { ref, isDragging } = useDraggable({
    id: `template:${name}`,
    type: TEMPLATE_DRAG_TYPE,
    data: dragData,
  })

  return (
    <div
      ref={ref}
      role="listitem"
      aria-label={`Template ${name}`}
      className={cn(
        'group flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm transition-colors select-none cursor-grab active:cursor-grabbing',
        isSelected
          ? 'border-ring bg-sidebar-accent text-sidebar-accent-foreground'
          : 'border-border/80 bg-card hover:border-ring/60 hover:bg-muted/40',
        isDragging && 'opacity-45',
      )}
    >
      <GripVertical className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1" onClick={onEdit}>
        <p className="truncate font-mono text-xs font-medium">{name}</p>
        <p className="text-[11px] text-muted-foreground">
          {schemaBrief}
          {usageCount > 0 ? ` · ${usageCount} ${usageCount === 1 ? 'ref' : 'refs'}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Edit template ${name}`}
          className="text-muted-foreground hover:text-foreground"
          onClick={onEdit}
        >
          <Pencil className="size-3" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Delete template ${name}`}
          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          onClick={onDelete}
        >
          <Trash2 className="size-3" />
        </Button>
      </div>
    </div>
  )
}

export function Sidebar() {
  const doc = useDraftStore((s) => s.doc)
  const activeView = useDraftStore((s) => s.activeView)
  const selectedPath = useDraftStore((s) => s.selectedPath)
  const selectedTemplate = useDraftStore((s) => s.selectedTemplate)
  const selectPath = useDraftStore((s) => s.selectPath)
  const addPath = useDraftStore((s) => s.addPath)
  const deletePath = useDraftStore((s) => s.deletePath)
  const addTemplate = useDraftStore((s) => s.addTemplate)
  const selectTemplate = useDraftStore((s) => s.selectTemplate)
  const deleteTemplate = useDraftStore((s) => s.deleteTemplate)

  const pathEntries = Object.entries(doc.paths)
  const templateEntries = Object.entries(doc.components?.schemas ?? {})

  return (
    <aside
      aria-label="Workspace sidebar"
      className="flex w-full shrink-0 flex-col border-b border-border bg-sidebar md:w-72 md:border-r md:border-b-0 md:overflow-y-auto"
    >
      {/* Paths section */}
      <section aria-label="Paths" className="border-b border-sidebar-border p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <Route className="size-3.5" aria-hidden="true" />
            <span>Paths</span>
            <span className="font-normal">({pathEntries.length})</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="xs"
            aria-label="Add path"
            onClick={() => addPath()}
          >
            <Plus className="size-3" />
            Add
          </Button>
        </div>

        {pathEntries.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
            No paths yet. Add one to open its canvas.
          </p>
        ) : (
          <div role="list" className="flex flex-col gap-1">
            {pathEntries.map(([path, pathItem]) => {
              const methods = getPathMethods(pathItem)
              const isSelected = activeView === 'path' && selectedPath === path
              return (
                <div
                  key={path}
                  role="listitem"
                  className={cn(
                    'group flex items-start justify-between gap-1 rounded-md border px-2 py-1.5 transition-colors',
                    isSelected
                      ? 'border-ring bg-sidebar-accent text-sidebar-accent-foreground'
                      : 'border-transparent hover:border-border hover:bg-muted/50',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => selectPath(path)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate font-mono text-xs font-medium">{path}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {methods.length === 0 ? (
                        <span className="text-[10px] text-muted-foreground">No methods</span>
                      ) : (
                        methods.map((method) => (
                          <MethodBadge key={method} method={method} compact />
                        ))
                      )}
                    </div>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Delete path ${path}`}
                    className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => deletePath(path)}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Schema Templates ($ref) section */}
      <section aria-label="Templates" className="flex-1 p-3">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <Boxes className="size-3.5" aria-hidden="true" />
            <span>Templates</span>
            <span className="font-normal">({templateEntries.length})</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="xs"
            aria-label="Add template"
            onClick={() => addTemplate()}
          >
            <Plus className="size-3" />
            Add
          </Button>
        </div>
        <p className="mb-2 text-[11px] text-muted-foreground">
          Drag a template onto a Request, Response, or YAML editor to link a{' '}
          <code className="font-mono">$ref</code>.
        </p>

        {templateEntries.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
            No templates yet. Create a reusable schema here.
          </p>
        ) : (
          <div role="list" className="flex flex-col gap-1.5">
            {templateEntries.map(([name, schema]) => {
              const schemaBrief = describeSchemaBrief(schema)
              const usageCount = findSchemaRefUsages(doc, name).length
              const isSelected = activeView === 'template' && selectedTemplate === name
              return (
                <DraggableTemplateItem
                  key={name}
                  name={name}
                  schemaBrief={schemaBrief}
                  usageCount={usageCount}
                  isSelected={isSelected}
                  onEdit={() => selectTemplate(name)}
                  onDelete={() => deleteTemplate(name)}
                />
              )
            })}
          </div>
        )}
      </section>
    </aside>
  )
}
