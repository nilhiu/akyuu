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
import { ShapeBackdrop, ShapeBadge } from '@/components/ExpressiveShape'
import { HelpTooltip } from '@/components/HelpTooltip'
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
            'h-6.5 min-w-0 flex-1 rounded-full px-2.5 font-mono text-xs',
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
        <p role="alert" className="mt-0.5 text-[11px] font-medium text-destructive">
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
            ? 'mt-1 ml-2.5 border-l-2 border-primary/20 pl-2'
            : 'mt-1 ml-1.5 border-l-2 border-primary/15 pl-1.5'),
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
                'm3-morph-card group flex items-start justify-between gap-1.5 border px-2.5 py-2',
                isSelected
                  ? 'rounded-[22px] border-primary/45 bg-primary-container text-on-primary-container shadow-xs'
                  : 'rounded-[14px] border-transparent bg-surface-lowest/65 hover:rounded-[20px] hover:border-primary/25 hover:bg-surface-lowest',
              )}
            >
              <button
                type="button"
                title={node.path}
                onClick={() => onSelectPath(node.path)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex items-center gap-1.5">
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full bg-tertiary"
                    />
                  )}
                  <p className="truncate font-mono text-xs font-semibold">{node.label}</p>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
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
                className="shrink-0 text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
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
                  'm3-morph-card flex items-center justify-between gap-1 border px-2 py-1.5',
                  isCollapsed && containsSelected
                    ? 'rounded-[18px] border-primary/45 bg-primary-container/70 text-on-primary-container'
                    : 'rounded-[14px] border-transparent hover:rounded-[18px] hover:border-border/80 hover:bg-surface-lowest/80',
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
                          className="size-3.5 shrink-0 text-secondary"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          className="size-3.5 shrink-0 text-secondary"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate font-mono text-xs font-bold">{node.label}</span>
                      <span className="shrink-0 rounded-full bg-surface-high px-1.5 py-0 text-[10px] font-semibold text-muted-foreground">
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
                        className="size-5 text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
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
        'm3-morph-card group flex items-center gap-2 border px-2.5 py-2 text-sm select-none cursor-grab active:cursor-grabbing',
        isSelected
          ? 'rounded-[24px] border-tertiary/55 bg-tertiary-container text-on-tertiary-container shadow-xs'
          : 'rounded-[18px] border-border/80 bg-surface-lowest hover:rounded-[24px] hover:border-tertiary/50 hover:bg-tertiary-container/35 hover:-translate-y-0.5 hover:shadow-xs',
        isDragging && 'opacity-45',
      )}
    >
      <ShapeBadge shape="gem" tone="tertiary" size="xs">
        <GripVertical className="size-2.5" aria-hidden="true" />
      </ShapeBadge>
      <div className="min-w-0 flex-1" onClick={onEdit}>
        <p className="truncate font-mono text-xs font-semibold">{name}</p>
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
          className="text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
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
      className="relative flex w-full shrink-0 flex-col overflow-hidden rounded-[26px] border border-border/80 bg-surface-low shadow-xs md:w-72"
    >
      {/* Subtle decorative sakura blossom watermark */}
      <ShapeBackdrop
        shape="flower"
        className="pointer-events-none absolute -right-10 -bottom-10 size-40 text-tertiary/8 dark:text-tertiary/10"
      />

      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-x-hidden md:overflow-y-auto">
        {/* Paths section */}
        <section aria-label="Paths" className="border-b border-sidebar-border/80 p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShapeBadge shape="clover4" tone="secondary" size="md" interactive>
              <Route className="size-3.5" aria-hidden="true" />
            </ShapeBadge>
            <div className="font-expressive flex items-center gap-1 text-xs font-bold tracking-wide text-foreground uppercase">
              <span>Paths</span>
              <span className="rounded-full bg-secondary-container/75 px-1.5 py-0.5 text-[10px] font-bold text-on-secondary-container">
                ({pathKeys.length})
              </span>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            aria-label="Add path"
            onClick={() => addPath()}
          >
            <Plus className="size-3" />
            Add
          </Button>
        </div>

        {pathKeys.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 rounded-[20px] border border-dashed border-secondary/45 bg-surface-lowest/60 p-4 text-center text-xs text-muted-foreground">
            <ShapeBadge shape="clover4" tone="secondary" size="sm">
              <Route className="size-3" />
            </ShapeBadge>
            <p>No paths yet. Add one to open its canvas.</p>
          </div>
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
        <section aria-label="Templates" className="flex-1 p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShapeBadge shape="flower" tone="tertiary" size="md" interactive>
              <Boxes className="size-3.5" aria-hidden="true" />
            </ShapeBadge>
            <div className="font-expressive flex items-center gap-1 text-xs font-bold tracking-wide text-foreground uppercase">
              <span>Templates</span>
              <span className="rounded-full bg-tertiary-container/80 px-1.5 py-0.5 text-[10px] font-bold text-on-tertiary-container">
                ({templateEntries.length})
              </span>
            </div>
            <HelpTooltip label="How templates work" align="center">
              Drag a template onto a Request, Response, or YAML editor—or click a body drop zone—to
              link a{' '}
              <code className="rounded bg-tertiary-container/65 px-1 py-0.5 font-mono text-[10px] text-on-tertiary-container">
                $ref
              </code>
              .
            </HelpTooltip>
          </div>
          <Button
            type="button"
            variant="tertiary"
            size="xs"
            aria-label="Add template"
            onClick={() => addTemplate()}
          >
            <Plus className="size-3" />
            Add
          </Button>
        </div>

        {templateEntries.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 rounded-[20px] border border-dashed border-tertiary/45 bg-surface-lowest/60 p-4 text-center text-xs text-muted-foreground">
            <ShapeBadge shape="flower" tone="tertiary" size="sm">
              <Boxes className="size-3" />
            </ShapeBadge>
            <p>No templates yet. Create a reusable schema here.</p>
          </div>
        ) : (
          <div role="list" className="flex flex-col gap-2">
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
      </div>
    </aside>
  )
}
