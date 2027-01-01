import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { useDraggable } from '@dnd-kit/react'
import { cn } from 'cn'
import { useShallow } from 'zustand/react/shallow'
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
import { MethodDots, MethodRibbon } from '@/components/MethodBadge'
import { TEMPLATE_DRAG_TYPE, type TemplateDragData } from '@/components/dnd'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  countSchemaRefUsages,
  getPathKeys,
  getPathMethods,
  getTemplateEntries,
  type HttpMethod,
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

interface HoveredMethodPreview {
  path: string
  rowEl: HTMLElement
  top: number
  left: number
  height: number
  curveRadius: number
}

interface HoveredMethodRibbonHandle {
  show: (path: string, rowEl: HTMLElement) => void
  hide: (path: string) => void
  clear: () => void
}

const RIBBON_SHADOW_PAD_Y = 4
const EMPTY_METHODS: HttpMethod[] = []

function HoveredMethodRibbon({
  ref,
  asideRef,
  scrollRef,
  methodsByPath,
  suppressed,
}: {
  ref: Ref<HoveredMethodRibbonHandle>
  asideRef: RefObject<HTMLElement | null>
  scrollRef: RefObject<HTMLDivElement | null>
  methodsByPath: Record<string, HttpMethod[]>
  suppressed: boolean
}) {
  const [hoveredPreview, setHoveredPreview] = useState<HoveredMethodPreview | null>(null)
  const methodsByPathRef = useRef(methodsByPath)
  const suppressedRef = useRef(suppressed)

  useEffect(() => {
    methodsByPathRef.current = methodsByPath
    suppressedRef.current = suppressed
  }, [methodsByPath, suppressed])

  const computePreviewPosition = useCallback(
    (
      rowEl: HTMLElement,
    ): { top: number; left: number; height: number; curveRadius: number } | null => {
      const asideEl = asideRef.current
      const scrollEl = scrollRef.current
      if (!asideEl || !scrollEl || !rowEl.isConnected) return null

      const rowRect = rowEl.getBoundingClientRect()
      const scrollRect = scrollEl.getBoundingClientRect()

      if (rowRect.bottom <= scrollRect.top + 4 || rowRect.top >= scrollRect.bottom - 4) {
        return null
      }

      if (window.innerWidth - rowRect.right < 56) {
        return null
      }

      const height = rowRect.height
      const curveRadius = Math.min(18, height / 2)
      const left = rowRect.right - curveRadius
      const top = rowRect.top - RIBBON_SHADOW_PAD_Y
      return { top, left, height, curveRadius }
    },
    [asideRef, scrollRef],
  )

  useImperativeHandle(
    ref,
    () => ({
      show(path: string, rowEl: HTMLElement) {
        if (suppressedRef.current) return
        const methods = methodsByPathRef.current[path] ?? EMPTY_METHODS
        if (methods.length === 0) {
          setHoveredPreview(null)
          return
        }
        const pos = computePreviewPosition(rowEl)
        if (!pos) {
          setHoveredPreview(null)
          return
        }
        setHoveredPreview({
          path,
          rowEl,
          top: pos.top,
          left: pos.left,
          height: pos.height,
          curveRadius: pos.curveRadius,
        })
      },
      hide(path: string) {
        setHoveredPreview((current) => (current?.path === path ? null : current))
      },
      clear() {
        setHoveredPreview(null)
      },
    }),
    [computePreviewPosition],
  )

  const hoveredRowEl = hoveredPreview?.rowEl ?? null

  useEffect(() => {
    if (!hoveredRowEl) return

    const syncOrDismiss = () => {
      const pos = computePreviewPosition(hoveredRowEl)
      if (!pos) {
        setHoveredPreview(null)
      } else {
        setHoveredPreview((current) =>
          current && current.rowEl === hoveredRowEl
            ? {
                ...current,
                top: pos.top,
                left: pos.left,
                height: pos.height,
                curveRadius: pos.curveRadius,
              }
            : current,
        )
      }
    }

    const dismiss = () => {
      setHoveredPreview(null)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismiss()
      }
    }

    const scrollEl = scrollRef.current
    scrollEl?.addEventListener('scroll', syncOrDismiss, { passive: true })
    window.addEventListener('resize', syncOrDismiss, { passive: true })
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('blur', dismiss)

    return () => {
      scrollEl?.removeEventListener('scroll', syncOrDismiss)
      window.removeEventListener('resize', syncOrDismiss)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', dismiss)
    }
  }, [computePreviewPosition, hoveredRowEl, scrollRef])

  const previewMethods =
    hoveredPreview && !suppressed ? (methodsByPath[hoveredPreview.path] ?? EMPTY_METHODS) : EMPTY_METHODS

  if (!hoveredPreview || previewMethods.length === 0) {
    return null
  }

  return createPortal(
    <div
      key={hoveredPreview.path}
      role="tooltip"
      aria-label={`Methods for ${hoveredPreview.path}`}
      style={{
        position: 'fixed',
        top: hoveredPreview.top,
        left: hoveredPreview.left,
        paddingTop: RIBBON_SHADOW_PAD_Y,
        paddingBottom: RIBBON_SHADOW_PAD_Y,
        maskImage: `radial-gradient(circle at 0px 50%, transparent ${hoveredPreview.curveRadius - 0.5}px, black ${hoveredPreview.curveRadius + 0.25}px)`,
        WebkitMaskImage: `radial-gradient(circle at 0px 50%, transparent ${hoveredPreview.curveRadius - 0.5}px, black ${hoveredPreview.curveRadius + 0.25}px)`,
      }}
      className="pointer-events-none z-50 overflow-hidden pr-2"
    >
      <MethodRibbon
        methods={previewMethods}
        height={hoveredPreview.height}
        curveRadius={hoveredPreview.curveRadius}
        className="m3-float-badge"
      />
    </div>,
    document.body,
  )
}

const HOVER_ACTIONS_REVEAL_CLASS =
  'pointer-events-none absolute right-1 flex items-center gap-0.5 rounded-r-[14px] pl-4 opacity-0 transition-opacity duration-150 group-hover/row:pointer-events-auto group-hover/row:opacity-100 group-has-[:focus-visible]/row:pointer-events-auto group-has-[:focus-visible]/row:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:static [@media(hover:none)]:bg-none [@media(hover:none)]:bg-transparent [@media(hover:none)]:pl-0 [@media(hover:none)]:opacity-100'

function isFocusVisibleEvent(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.matches(':focus-visible')
}

function PathTreeNodes({
  nodes,
  methodsByPath,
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
  onHoverPath,
  onLeavePath,
}: {
  nodes: PathTreeNode[]
  methodsByPath: Record<string, HttpMethod[]>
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
  onHoverPath: (path: string, rowEl: HTMLElement) => void
  onLeavePath: (path: string) => void
}) {
  return (
    <div
      role="list"
      className={cn(
        'flex flex-col gap-0.5',
        depth > 0 &&
          (depth <= 4
            ? 'mt-0.5 ml-2.5 border-l-2 border-primary/20 pl-2'
            : 'mt-0.5 ml-1.5 border-l-2 border-primary/15 pl-1.5'),
      )}
    >
      {nodes.map((node) => {
        if (node.kind === 'path') {
          const methods = methodsByPath[node.path] ?? EMPTY_METHODS
          const isSelected = activeView === 'path' && selectedPath === node.path
          return (
            <div
              key={node.path}
              role="listitem"
              onMouseEnter={(e) => onHoverPath(node.path, e.currentTarget)}
              onMouseLeave={() => onLeavePath(node.path)}
              onFocus={(e) => {
                if (isFocusVisibleEvent(e.target)) {
                  onHoverPath(node.path, e.currentTarget)
                }
              }}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  onLeavePath(node.path)
                }
              }}
              className={cn(
                'cv-sidebar-row m3-morph-card group/row relative flex items-center justify-between gap-1.5 border px-2 py-1.5',
                isSelected
                  ? 'rounded-[18px] border-primary/45 bg-primary-container text-on-primary-container shadow-xs'
                  : 'rounded-[12px] border-transparent bg-surface-lowest/55 hover:rounded-[18px] hover:border-primary/25 hover:bg-surface-lowest',
              )}
            >
              <button
                type="button"
                title={node.path}
                aria-current={isSelected ? 'page' : undefined}
                onClick={() => onSelectPath(node.path)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left outline-none focus-visible:underline"
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="h-3 w-1 shrink-0 rounded-full bg-primary"
                  />
                )}
                <span className="truncate font-mono text-xs font-semibold">{node.label}</span>
              </button>

              {methods.length > 0 && (
                <MethodDots
                  methods={methods}
                  className="transition-[opacity,transform] duration-200 ease-out group-hover/row:translate-x-2 group-hover/row:opacity-0 group-has-[:focus-visible]/row:translate-x-2 group-has-[:focus-visible]/row:opacity-0 [@media(hover:none)]:hidden"
                />
              )}

              <div
                className={cn(
                  HOVER_ACTIONS_REVEAL_CLASS,
                  isSelected
                    ? 'bg-gradient-to-r from-transparent via-primary-container/95 via-30% to-primary-container'
                    : 'bg-gradient-to-r from-transparent via-surface-lowest/95 via-30% to-surface-lowest',
                )}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete path ${node.path}`}
                  className="size-5 shrink-0 text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
                  onClick={() => onDeletePath(node.path)}
                >
                  <Trash2 className="size-3" />
                </Button>
              </div>
            </div>
          )
        }

        const isCollapsed = Boolean(collapsedPrefixes[node.prefix])
        const isEditing = editingGroupPrefix === node.prefix
        const exactPath = node.exactPath
        const exactMethods = exactPath ? (methodsByPath[exactPath] ?? EMPTY_METHODS) : EMPTY_METHODS
        const isExactSelected =
          exactPath !== undefined && activeView === 'path' && selectedPath === exactPath
        const containsSelected =
          activeView === 'path' && selectedPath !== null && node.paths.includes(selectedPath)
        const isCollapsedWithSelectedChild =
          isCollapsed && containsSelected && !isExactSelected

        return (
          <div key={node.prefix} role="listitem">
            <div role="group" aria-label={`Group ${node.prefix}`}>
              <div
                onMouseEnter={
                  exactPath && !isEditing
                    ? (e) => onHoverPath(exactPath, e.currentTarget)
                    : undefined
                }
                onMouseLeave={exactPath ? () => onLeavePath(exactPath) : undefined}
                onFocus={
                  exactPath && !isEditing
                    ? (e) => {
                        if (isFocusVisibleEvent(e.target)) {
                          onHoverPath(exactPath, e.currentTarget)
                        }
                      }
                    : undefined
                }
                onBlur={
                  exactPath
                    ? (e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          onLeavePath(exactPath)
                        }
                      }
                    : undefined
                }
                className={cn(
                  'm3-morph-card group/row relative flex items-center justify-between gap-1 border px-1.5 py-1.5',
                  isExactSelected
                    ? 'rounded-[18px] border-primary/45 bg-primary-container text-on-primary-container shadow-xs'
                    : isCollapsedWithSelectedChild
                      ? 'rounded-[18px] border-primary/35 bg-primary-container/65 text-on-primary-container'
                      : exactPath
                        ? 'rounded-[12px] border-transparent hover:rounded-[18px] hover:border-primary/25 hover:bg-surface-lowest'
                        : 'rounded-[12px] border-transparent hover:rounded-[16px] hover:border-border/80 hover:bg-surface-lowest/85',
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
                    {exactPath ? (
                      <div className="flex min-w-0 flex-1 items-center gap-0.5">
                        <button
                          type="button"
                          aria-expanded={!isCollapsed}
                          aria-label={`Toggle group ${node.prefix}`}
                          title={isCollapsed ? `Expand ${node.prefix}` : `Collapse ${node.prefix}`}
                          onClick={() => onToggleGroup(node.prefix)}
                          className="inline-flex size-5 shrink-0 items-center justify-center rounded-md text-secondary transition-colors hover:bg-secondary-container/60 focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="size-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="size-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          title={exactPath}
                          aria-current={isExactSelected ? 'page' : undefined}
                          onClick={() => onSelectPath(exactPath)}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left outline-none focus-visible:underline"
                        >
                          {isExactSelected && (
                            <span
                              aria-hidden="true"
                              className="h-3 w-1 shrink-0 rounded-full bg-primary"
                            />
                          )}
                          <span className="truncate font-mono text-xs font-bold">{node.label}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        aria-label={`Toggle group ${node.prefix}`}
                        title={node.prefix}
                        onClick={() => onToggleGroup(node.prefix)}
                        className="flex min-w-0 flex-1 items-center gap-1 pl-0.5 text-left outline-none focus-visible:underline"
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
                        <span
                          className={cn(
                            'truncate font-mono text-xs font-semibold',
                            isCollapsedWithSelectedChild
                              ? 'text-on-primary-container'
                              : 'text-muted-foreground',
                          )}
                        >
                          {node.label}
                        </span>
                      </button>
                    )}

                    <div className="flex shrink-0 items-center gap-1.5 transition-opacity duration-150 group-hover/row:opacity-0 group-has-[:focus-visible]/row:opacity-0 [@media(hover:none)]:hidden">
                      {exactMethods.length > 0 && (
                        <MethodDots
                          methods={exactMethods}
                          className="transition-transform duration-200 ease-out group-hover/row:translate-x-2 group-has-[:focus-visible]/row:translate-x-2"
                        />
                      )}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'rounded-full px-1.5 py-0 text-[10px] font-semibold tabular-nums',
                          isExactSelected || isCollapsedWithSelectedChild
                            ? 'bg-primary/15 text-on-primary-container/85'
                            : 'bg-surface-high/90 text-muted-foreground',
                        )}
                      >
                        {node.pathCount}
                      </span>
                    </div>

                    <div
                      className={cn(
                        HOVER_ACTIONS_REVEAL_CLASS,
                        isExactSelected
                          ? 'bg-gradient-to-r from-transparent via-primary-container/95 via-25% to-primary-container'
                          : isCollapsedWithSelectedChild
                            ? 'bg-gradient-to-r from-transparent via-primary-container/90 via-25% to-primary-container/90'
                            : 'bg-gradient-to-r from-transparent via-surface-lowest/95 via-25% to-surface-lowest',
                      )}
                    >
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
                  methodsByPath={methodsByPath}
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
                  onHoverPath={onHoverPath}
                  onLeavePath={onLeavePath}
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
        'cv-sidebar-card m3-morph-card group flex items-center gap-2 border px-2.5 py-2 text-sm select-none cursor-grab active:cursor-grabbing',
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

const TemplatesSection = memo(function TemplatesSection({
  activeTemplateName,
  onAddTemplate,
  onSelectTemplate,
  onDeleteTemplate,
}: {
  activeTemplateName: string | null
  onAddTemplate: () => void
  onSelectTemplate: (name: string) => void
  onDeleteTemplate: (name: string) => void
}) {
  const paths = useDraftStore((s) => s.doc.paths)
  const schemas = useDraftStore((s) => s.doc.components?.schemas)

  const templateItems = useMemo(() => {
    const docSlice = { paths, components: { schemas } }
    const entries = getTemplateEntries(docSlice)
    if (entries.length === 0) return []
    const usageCounts = countSchemaRefUsages(docSlice)
    return entries.map(([name, schema]) => ({
      name,
      schemaBrief: describeSchemaBrief(schema),
      usageCount: usageCounts.get(name) ?? 0,
    }))
  }, [paths, schemas])

  return (
    <section aria-label="Templates" className="flex-1 p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShapeBadge shape="flower" tone="tertiary" size="md" interactive>
            <Boxes className="size-3.5" aria-hidden="true" />
          </ShapeBadge>
          <div className="font-expressive flex items-center gap-1 text-xs font-bold tracking-wide text-foreground uppercase">
            <span>Templates</span>
            <span className="rounded-full bg-tertiary-container/80 px-1.5 py-0.5 text-[10px] font-bold text-on-tertiary-container">
              ({templateItems.length})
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
          onClick={onAddTemplate}
        >
          <Plus className="size-3" />
          Add
        </Button>
      </div>

      {templateItems.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 rounded-[20px] border border-dashed border-tertiary/45 bg-surface-lowest/60 p-4 text-center text-xs text-muted-foreground">
          <ShapeBadge shape="flower" tone="tertiary" size="sm">
            <Boxes className="size-3" />
          </ShapeBadge>
          <p>No templates yet. Create a reusable schema here.</p>
        </div>
      ) : (
        <div role="list" className="flex flex-col gap-2">
          {templateItems.map(({ name, schemaBrief, usageCount }) => (
            <DraggableTemplateItem
              key={name}
              name={name}
              schemaBrief={schemaBrief}
              usageCount={usageCount}
              isSelected={activeTemplateName === name}
              onEdit={() => onSelectTemplate(name)}
              onDelete={() => onDeleteTemplate(name)}
            />
          ))}
        </div>
      )}
    </section>
  )
})

export function Sidebar() {
  const pathKeys = useDraftStore(useShallow((s) => getPathKeys(s.doc.paths)))
  const pathMethodMap = useDraftStore(
    useShallow((s) => {
      const result: Record<string, string> = {}
      for (const path of getPathKeys(s.doc.paths)) {
        result[path] = getPathMethods(s.doc.paths[path]).join(',')
      }
      return result
    }),
  )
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

  const asideRef = useRef<HTMLElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const ribbonRef = useRef<HoveredMethodRibbonHandle>(null)

  const pathTree = useMemo(() => buildPathTree(pathKeys), [pathKeys])
  const methodsByPath = useMemo(() => {
    const result: Record<string, HttpMethod[]> = {}
    for (const [path, joined] of Object.entries(pathMethodMap)) {
      result[path] = joined ? (joined.split(',') as HttpMethod[]) : EMPTY_METHODS
    }
    return result
  }, [pathMethodMap])

  const handleHoverPath = useCallback((path: string, rowEl: HTMLElement) => {
    ribbonRef.current?.show(path, rowEl)
  }, [])

  const handleLeavePath = useCallback((path: string) => {
    ribbonRef.current?.hide(path)
  }, [])

  const handleAddTemplate = useCallback(() => {
    addTemplate()
  }, [addTemplate])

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

  const handleStartRenameGroup = (prefix: string) => {
    ribbonRef.current?.clear()
    setEditingGroupPrefix(prefix)
  }

  const handleDeleteGroup = (prefix: string) => {
    ribbonRef.current?.clear()
    setEditingGroupPrefix((current) => (current === prefix ? null : current))
    deletePathGroup(prefix)
  }

  const activeTemplateName = activeView === 'template' ? selectedTemplate : null

  return (
    <aside
      ref={asideRef}
      aria-label="Workspace sidebar"
      className="relative flex w-full shrink-0 flex-col overflow-hidden rounded-[26px] border border-border/80 bg-surface-low shadow-xs md:w-72"
    >
      {/* Subtle decorative sakura blossom watermark */}
      <ShapeBackdrop
        shape="flower"
        className="pointer-events-none absolute -right-10 -bottom-10 size-40 text-tertiary/8 dark:text-tertiary/10"
      />

      <div
        ref={scrollRef}
        className="relative z-10 flex min-h-0 flex-1 flex-col overflow-x-hidden md:overflow-y-auto"
      >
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
            methodsByPath={methodsByPath}
            depth={0}
            activeView={activeView}
            selectedPath={selectedPath}
            collapsedPrefixes={collapsedPrefixes}
            editingGroupPrefix={editingGroupPrefix}
            onSelectPath={selectPath}
            onDeletePath={deletePath}
            onToggleGroup={toggleGroup}
            onAddPathInGroup={handleAddPathInGroup}
            onStartRenameGroup={handleStartRenameGroup}
            onCommitRenameGroup={handleCommitRenameGroup}
            onCancelRenameGroup={handleCancelRenameGroup}
            onDeleteGroup={handleDeleteGroup}
            onHoverPath={handleHoverPath}
            onLeavePath={handleLeavePath}
          />
        )}
      </section>

        {/* Schema Templates ($ref) section */}
        <TemplatesSection
          activeTemplateName={activeTemplateName}
          onAddTemplate={handleAddTemplate}
          onSelectTemplate={selectTemplate}
          onDeleteTemplate={deleteTemplate}
        />
      </div>

      <HoveredMethodRibbon
        ref={ribbonRef}
        asideRef={asideRef}
        scrollRef={scrollRef}
        methodsByPath={methodsByPath}
        suppressed={editingGroupPrefix !== null}
      />
    </aside>
  )
}
