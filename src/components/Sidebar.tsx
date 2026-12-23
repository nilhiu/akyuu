import { useEffect, useRef, useState } from 'react'
import { useDraggable } from '@dnd-kit/react'
import { cn } from 'cn'
import {
  Boxes,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Pencil,
  Plus,
  Route,
  Trash2,
  X,
} from 'lucide-react'
import { MethodBadge } from '@/components/MethodBadge'
import { TEMPLATE_DRAG_TYPE, type TemplateDragData } from '@/components/dnd'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  findSchemaRefUsages,
  getPathKeys,
  getPathMethods,
  getTemplateEntries,
  type PathItemObject,
} from '@/lib/openapi'
import {
  buildPathTree,
  normalizeGroupPrefix,
  splitPathSegments,
  startsWithSegments,
  type PathTreeNode,
} from '@/lib/pathGroups'
import { describeSchemaBrief } from '@/lib/schemaYaml'
import { useDraftStore, type RenameResult } from '@/lib/store'

function GroupRenameInput({
  prefix,
  onCommit,
  onCancel,
}: {
  prefix: string
  onCommit: (nextPrefix: string) => RenameResult
  onCancel: () => void
}) {
  const [draft, setDraft] = useState(prefix)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const finishedRef = useRef(false)

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.focus()
    el.select()
  }, [])

  const commit = () => {
    if (finishedRef.current) return
    const result = onCommit(draft)
    if (result.ok) {
      finishedRef.current = true
      onCancel()
    } else if (result.reason === 'empty') {
      setError('Cannot be empty')
    } else if (result.reason === 'duplicate') {
      setError('Already exists')
    } else {
      finishedRef.current = true
      onCancel()
    }
  }

  const cancel = () => {
    if (finishedRef.current) return
    finishedRef.current = true
    onCancel()
  }

  return (
    <div className="w-full py-0.5">
      <div className="flex items-center gap-1">
        <Input
          ref={inputRef}
          aria-label={`Rename group ${prefix} prefix`}
          aria-invalid={error ? true : undefined}
          value={draft}
          placeholder="/api/v1"
          className={cn(
            'h-6 min-w-0 flex-1 px-1.5 font-mono text-xs',
            error && 'border-destructive focus-visible:border-destructive',
          )}
          onChange={(e) => {
            setDraft(e.target.value)
            if (error) setError(null)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              cancel()
            }
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Cancel renaming group ${prefix}`}
          className="size-5 shrink-0 text-muted-foreground hover:text-foreground"
          onMouseDown={(e) => e.preventDefault()}
          onClick={cancel}
        >
          <X className="size-3" />
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-0.5 text-[11px] text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

function PathTreeNodes({
  nodes,
  paths,
  depth,
  activeView,
  selectedPath,
  collapsedPrefixes,
  editingGroupPrefix,
  onSelectPath,
  onDeletePath,
  onToggleGroup,
  onAddPathInGroup,
  onStartRenameGroup,
  onCommitRenameGroup,
  onCancelRenameGroup,
  onDeleteGroup,
}: {
  nodes: PathTreeNode[]
  paths: Record<string, PathItemObject>
  depth: number
  activeView: 'path' | 'template'
  selectedPath: string | null
  collapsedPrefixes: Record<string, true>
  editingGroupPrefix: string | null
  onSelectPath: (path: string) => void
  onDeletePath: (path: string) => void
  onToggleGroup: (prefix: string) => void
  onAddPathInGroup: (prefix: string) => void
  onStartRenameGroup: (prefix: string) => void
  onCommitRenameGroup: (oldPrefix: string, nextPrefix: string) => RenameResult
  onCancelRenameGroup: (prefix: string) => void
  onDeleteGroup: (prefix: string) => void
}) {
  return (
    <div
      role="list"
      className={cn(
        'flex flex-col gap-1',
        depth > 0 &&
          (depth <= 4
            ? 'mt-1 ml-2 border-l border-sidebar-border/80 pl-1.5'
            : 'mt-1 ml-1 border-l border-sidebar-border/60 pl-1'),
      )}
    >
      {nodes.map((node) => {
        if (node.kind === 'path') {
          const methods = getPathMethods(paths[node.path])
          const isSelected = activeView === 'path' && selectedPath === node.path
          return (
            <div
              key={node.path}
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
                title={node.path}
                onClick={() => onSelectPath(node.path)}
                className="min-w-0 flex-1 text-left"
              >
                <p className="truncate font-mono text-xs font-medium">{node.label}</p>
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
                aria-label={`Delete path ${node.path}`}
                className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                onClick={() => onDeletePath(node.path)}
              >
                <Trash2 className="size-3" />
              </Button>
            </div>
          )
        }

        const isCollapsed = Boolean(collapsedPrefixes[node.prefix])
        const isEditing = editingGroupPrefix === node.prefix
        const containsSelected =
          activeView === 'path' && selectedPath !== null && node.paths.includes(selectedPath)

        return (
          <div key={node.prefix} role="listitem">
            <div role="group" aria-label={`Group ${node.prefix}`}>
              <div
                className={cn(
                  'flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 transition-colors',
                  isCollapsed && containsSelected
                    ? 'border-ring/60 bg-sidebar-accent/60 text-sidebar-accent-foreground'
                    : 'border-transparent hover:border-border/80 hover:bg-muted/40',
                )}
              >
                {isEditing ? (
                  <GroupRenameInput
                    key={node.prefix}
                    prefix={node.prefix}
                    onCommit={(nextPrefix) => onCommitRenameGroup(node.prefix, nextPrefix)}
                    onCancel={() => onCancelRenameGroup(node.prefix)}
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      aria-label={`Toggle group ${node.prefix}`}
                      title={node.prefix}
                      onClick={() => onToggleGroup(node.prefix)}
                      className="flex min-w-0 flex-1 items-center gap-1 text-left"
                    >
                      {isCollapsed ? (
                        <ChevronRight
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate font-mono text-xs font-semibold">
                        {node.label}
                      </span>
                      <span className="shrink-0 text-[10px] font-normal text-muted-foreground">
                        ({node.pathCount})
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Add path to group ${node.prefix}`}
                        title={`Add path to ${node.prefix}`}
                        className="size-5 text-muted-foreground hover:text-foreground"
                        onClick={() => onAddPathInGroup(node.prefix)}
                      >
                        <Plus className="size-3" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Rename group ${node.prefix}`}
                        title={`Rename group ${node.prefix}`}
                        className="size-5 text-muted-foreground hover:text-foreground"
                        onClick={() => onStartRenameGroup(node.prefix)}
                      >
                        <Pencil className="size-3" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Delete group ${node.prefix}`}
                        title={`Delete group ${node.prefix} (${node.pathCount} paths)`}
                        className="size-5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => onDeleteGroup(node.prefix)}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  </>
                )}
              </div>

              {!isCollapsed && (
                <PathTreeNodes
                  nodes={node.children}
                  paths={paths}
                  depth={depth + 1}
                  activeView={activeView}
                  selectedPath={selectedPath}
                  collapsedPrefixes={collapsedPrefixes}
                  editingGroupPrefix={editingGroupPrefix}
                  onSelectPath={onSelectPath}
                  onDeletePath={onDeletePath}
                  onToggleGroup={onToggleGroup}
                  onAddPathInGroup={onAddPathInGroup}
                  onStartRenameGroup={onStartRenameGroup}
                  onCommitRenameGroup={onCommitRenameGroup}
                  onCancelRenameGroup={onCancelRenameGroup}
                  onDeleteGroup={onDeleteGroup}
                />
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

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
  const renamePathGroup = useDraftStore((s) => s.renamePathGroup)
  const deletePathGroup = useDraftStore((s) => s.deletePathGroup)
  const addTemplate = useDraftStore((s) => s.addTemplate)
  const selectTemplate = useDraftStore((s) => s.selectTemplate)
  const deleteTemplate = useDraftStore((s) => s.deleteTemplate)

  const [collapsedPrefixes, setCollapsedPrefixes] = useState<Record<string, true>>({})
  const [editingGroupPrefix, setEditingGroupPrefix] = useState<string | null>(null)

  const pathKeys = getPathKeys(doc.paths)
  const pathTree = buildPathTree(pathKeys)
  const templateEntries = getTemplateEntries(doc)

  const toggleGroup = (prefix: string) => {
    setCollapsedPrefixes((prev) => {
      if (prev[prefix]) {
        const next = { ...prev }
        delete next[prefix]
        return next
      }
      return { ...prev, [prefix]: true }
    })
  }

  const expandGroupAndAncestors = (prefix: string) => {
    const segments = splitPathSegments(prefix)
    setCollapsedPrefixes((prev) => {
      let changed = false
      const next = { ...prev }
      for (let i = 1; i <= segments.length; i += 1) {
        const ancestor = `/${segments.slice(0, i).join('/')}`
        if (next[ancestor]) {
          delete next[ancestor]
          changed = true
        }
      }
      return changed ? next : prev
    })
  }

  const migrateCollapsedPrefixes = (oldPrefix: string, nextPrefixRaw: string) => {
    const normalizedNext = normalizeGroupPrefix(nextPrefixRaw)
    if (!normalizedNext) return
    const oldSegments = splitPathSegments(oldPrefix)
    const nextSegments = splitPathSegments(normalizedNext)
    setCollapsedPrefixes((prev) => {
      let changed = false
      const next: Record<string, true> = {}
      for (const key of Object.keys(prev)) {
        const keySegments = splitPathSegments(key)
        if (startsWithSegments(keySegments, oldSegments)) {
          changed = true
          const remapped = [...nextSegments, ...keySegments.slice(oldSegments.length)]
          if (remapped.length > 0) {
            next[`/${remapped.join('/')}`] = true
          }
        } else {
          next[key] = true
        }
      }
      return changed ? next : prev
    })
  }

  const handleAddPathInGroup = (prefix: string) => {
    expandGroupAndAncestors(prefix)
    addPath(`${prefix}/new-path`)
  }

  const handleCommitRenameGroup = (oldPrefix: string, nextPrefix: string): RenameResult => {
    const result = renamePathGroup(oldPrefix, nextPrefix)
    if (result.ok) {
      migrateCollapsedPrefixes(oldPrefix, nextPrefix)
    }
    return result
  }

  const handleCancelRenameGroup = (prefix: string) => {
    setEditingGroupPrefix((current) => (current === prefix ? null : current))
  }

  const handleDeleteGroup = (prefix: string) => {
    setEditingGroupPrefix((current) => (current === prefix ? null : current))
    deletePathGroup(prefix)
  }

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
            <span className="font-normal">({pathKeys.length})</span>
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

        {pathKeys.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
            No paths yet. Add one to open its canvas.
          </p>
        ) : (
          <PathTreeNodes
            nodes={pathTree}
            paths={doc.paths}
            depth={0}
            activeView={activeView}
            selectedPath={selectedPath}
            collapsedPrefixes={collapsedPrefixes}
            editingGroupPrefix={editingGroupPrefix}
            onSelectPath={selectPath}
            onDeletePath={deletePath}
            onToggleGroup={toggleGroup}
            onAddPathInGroup={handleAddPathInGroup}
            onStartRenameGroup={setEditingGroupPrefix}
            onCommitRenameGroup={handleCommitRenameGroup}
            onCancelRenameGroup={handleCancelRenameGroup}
            onDeleteGroup={handleDeleteGroup}
          />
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
