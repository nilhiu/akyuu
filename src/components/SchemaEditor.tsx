import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useDroppable } from '@dnd-kit/react'
import { cn } from 'cn'
import {
  AlertTriangle,
  Braces,
  ChevronDown,
  FileCode2,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Unlink,
  X,
} from 'lucide-react'
import { ExpandableYamlPreview } from '@/components/ExpandableYamlPreview'
import { ShapeBadge } from '@/components/ExpressiveShape'
import { HelpTooltip } from '@/components/HelpTooltip'
import {
  TEMPLATE_DRAG_TYPE,
  ownerKey,
  type CanvasDropData,
} from '@/components/dnd'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  collectReferencedTemplates,
  extractSchemaExample,
  getExampleAtOwner,
  getSchemaAtOwner,
  getTemplateEntries,
  isDanglingSchemaRef,
  isPlainRecord,
  parseSchemaRef,
  type SchemaObject,
  type SchemaOwner,
} from '@/lib/openapi'
import {
  applyYamlEnterIndent,
  applyYamlTabIndent,
  countSchemaFields,
  describeSchemaBrief,
  schemaToExampleYaml,
  toggleYamlOptionalLines,
  type YamlParseErrorLocation,
} from '@/lib/schemaYaml'
import { draftStore, useDraftStore } from '@/lib/store'
import {
  HIGHLIGHT_TOKEN_CLASSES,
  tokenizeYamlLines,
} from '@/lib/yamlHighlight'

const YAML_PLACEHOLDER = `id: 1
name: Ada
nickname: !opt Akyuu
active: true
tags: !opt
  - admin
meta:
  score: 9.5`

const PLACEHOLDER_LINE_COUNT = YAML_PLACEHOLDER.split('\n').length
const EDITOR_LINE_HEIGHT_PX = 20 // matches leading-5
const EDITOR_VERTICAL_PADDING_PX = 22 // py-2.5 (20px) + 2px inner breathing room

interface YamlParseErrorState {
  message: string
  location?: YamlParseErrorLocation
}

function yamlInputLabel(owner: SchemaOwner): string {
  if (owner.kind === 'request') return 'Request body YAML schema'
  if (owner.kind === 'response') return `Response ${owner.statusCode} YAML schema`
  return `Template ${owner.name} YAML schema`
}

function yamlDropLabel(owner: SchemaOwner): string {
  if (owner.kind === 'request') return 'Request body YAML drop zone'
  if (owner.kind === 'response') return `Response ${owner.statusCode} YAML drop zone`
  return `Template ${owner.name} YAML drop zone`
}

interface PickerMenuPosition {
  left: number
  width: number
  top?: number
  bottom?: number
  maxHeight: number
}

function computePickerMenuPosition(anchor: HTMLElement): PickerMenuPosition {
  const rect = anchor.getBoundingClientRect()
  const gap = 6
  const margin = 12
  const spaceBelow = window.innerHeight - rect.bottom - gap - margin
  const spaceAbove = rect.top - gap - margin
  const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow
  const width = Math.min(rect.width, window.innerWidth - margin * 2)
  const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin))

  if (openUpward) {
    return {
      left,
      width,
      bottom: window.innerHeight - rect.top + gap,
      maxHeight: Math.min(340, Math.max(140, spaceAbove)),
    }
  }
  return {
    left,
    width,
    top: rect.bottom + gap,
    maxHeight: Math.min(340, Math.max(140, spaceBelow)),
  }
}

export function SchemaEditor({
  owner,
  isDraggingTemplate,
  allowRootRef = true,
  dropZoneLabel,
}: {
  owner: SchemaOwner
  isDraggingTemplate: boolean
  allowRootRef?: boolean
  dropZoneLabel: string
}) {
  const schema = useDraftStore((s) => getSchemaAtOwner(s.doc, owner))
  const example = useDraftStore((s) => getExampleAtOwner(s.doc, owner))
  const schemas = useDraftStore((s) => s.doc.components?.schemas)
  const applySchemaYaml = useDraftStore((s) => s.applySchemaYaml)
  const addTemplate = useDraftStore((s) => s.addTemplate)
  const linkSchemaRef = useDraftStore((s) => s.linkSchemaRef)
  const detachSchemaRef = useDraftStore((s) => s.detachSchemaRef)
  const clearSchemaRef = useDraftStore((s) => s.clearSchemaRef)
  const recreateMissingTemplate = useDraftStore((s) => s.recreateMissingTemplate)
  const selectTemplate = useDraftStore((s) => s.selectTemplate)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  const ownerId = ownerKey(owner)

  const [localEdit, setLocalEdit] = useState<{
    ownerId: string
    text: string
    error: YamlParseErrorState | null
    syncedSchema: SchemaObject | undefined
    syncedExample: unknown
  } | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerPosition, setPickerPosition] = useState<PickerMenuPosition | null>(null)
  const [customOpenOwnerId, setCustomOpenOwnerId] = useState<string | null>(null)
  const [showSchemaPreview, setShowSchemaPreview] = useState(false)
  const pickerContainerRef = useRef<HTMLDivElement>(null)
  const pickerMenuRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const backdropRef = useRef<HTMLPreElement>(null)

  const isLocalCurrent =
    localEdit !== null &&
    localEdit.ownerId === ownerId &&
    localEdit.syncedSchema === schema &&
    localEdit.syncedExample === example

  // Skip AST re-serialization while typing valid YAML; displayText uses localEdit.text directly
  const externalYaml = useMemo(
    () => (isLocalCurrent ? '' : schemaToExampleYaml(schema, example)),
    [isLocalCurrent, schema, example],
  )

  const displayText = isLocalCurrent ? localEdit.text : externalYaml
  const parseError = isLocalCurrent ? localEdit.error : null

  const hasStoredBody = Boolean(schema || example !== undefined)
  const hasLiveLocalEdit = isLocalCurrent && (localEdit.text.length > 0 || localEdit.error !== null)
  const isCustomEditorExpanded =
    !allowRootRef || hasStoredBody || hasLiveLocalEdit || customOpenOwnerId === ownerId

  const isPickerOpen = pickerOpen && !isDraggingTemplate && pickerPosition !== null

  useEffect(() => {
    if (!isPickerOpen) return

    const syncPosition = () => {
      const anchor = pickerContainerRef.current
      if (!anchor) return
      const rect = anchor.getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setPickerOpen(false)
        return
      }
      setPickerPosition(computePickerMenuPosition(anchor))
    }

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPickerOpen(false)
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (
        target &&
        (pickerContainerRef.current?.contains(target) || pickerMenuRef.current?.contains(target))
      ) {
        return
      }
      setPickerOpen(false)
    }
    const onScroll = (event: Event) => {
      const target = event.target as Node | null
      if (target && pickerMenuRef.current?.contains(target)) return
      syncPosition()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', syncPosition)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', syncPosition)
    }
  }, [isPickerOpen])

  const togglePicker = () => {
    if (isPickerOpen) {
      setPickerOpen(false)
      return
    }
    const anchor = pickerContainerRef.current
    if (!anchor) return
    setPickerPosition(computePickerMenuPosition(anchor))
    setPickerOpen(true)
  }

  const bodyDropData: CanvasDropData = {
    kind: 'schema-body',
    owner,
  }
  const { ref: bodyDropRef, isDropTarget: isBodyDropTarget } = useDroppable({
    id: `body:${ownerId}`,
    accept: TEMPLATE_DRAG_TYPE,
    disabled: !allowRootRef,
    collisionPriority: 2,
    data: bodyDropData,
  })

  const yamlDropData: CanvasDropData = {
    kind: 'schema-yaml-insert',
    owner,
  }
  const { ref: yamlDropRef, isDropTarget: isYamlDropTarget } = useDroppable({
    id: `yaml:${ownerId}`,
    accept: TEMPLATE_DRAG_TYPE,
    disabled: Boolean(allowRootRef && (schema?.$ref || !isCustomEditorExpanded)),
    collisionPriority: 2,
    data: yamlDropData,
  })

  const componentsSlice = useMemo(() => ({ components: { schemas } }), [schemas])
  const templateEntries = getTemplateEntries(componentsSlice)
  const linkedRefName = parseSchemaRef(schema?.$ref)
  const dangling = isDanglingSchemaRef(componentsSlice, schema)
  const rawLinkedTemplate = linkedRefName ? schemas?.[linkedRefName] : undefined
  const linkedTemplate = isPlainRecord(rawLinkedTemplate) ? rawLinkedTemplate : undefined
  const linkedPreviewYaml = useMemo(() => {
    if (!linkedTemplate) return ''
    return schemaToExampleYaml(linkedTemplate, extractSchemaExample(linkedTemplate))
  }, [linkedTemplate])
  const referencedTemplates = useMemo(
    () => collectReferencedTemplates(componentsSlice, schema),
    [componentsSlice, schema],
  )
  const fieldCounts = useMemo(() => countSchemaFields(schema), [schema])
  const highlightedLines = useMemo(() => tokenizeYamlLines(displayText), [displayText])
  const schemaJsonPreview = useMemo(
    () => (showSchemaPreview && schema ? JSON.stringify(schema, null, 2) : null),
    [showSchemaPreview, schema],
  )

  const minRows = owner.kind === 'template' ? 8 : 5
  const maxRows = owner.kind === 'template' ? 28 : 18
  const lineCount = displayText.length === 0 ? PLACEHOLDER_LINE_COUNT : displayText.split('\n').length
  const visibleRows =
    displayText.length === 0
      ? Math.min(maxRows, Math.max(minRows, PLACEHOLDER_LINE_COUNT))
      : Math.min(maxRows, Math.max(minRows, lineCount + 1))
  const editorHeightPx = visibleRows * EDITOR_LINE_HEIGHT_PX + EDITOR_VERTICAL_PADDING_PX
  const errorLineNumber = parseError?.location?.line ?? null

  const syncBackdropScroll = () => {
    const textarea = textareaRef.current
    const backdrop = backdropRef.current
    if (!textarea || !backdrop) return
    backdrop.scrollTop = textarea.scrollTop
    backdrop.scrollLeft = textarea.scrollLeft
  }

  useEffect(() => {
    syncBackdropScroll()
  }, [displayText])

  const handleYamlChange = (nextText: string) => {
    const result = applySchemaYaml(owner, nextText)
    const latestDoc = draftStore.getState().doc
    setLocalEdit({
      ownerId,
      text: nextText,
      error: result.ok ? null : { message: result.error, location: result.location },
      syncedSchema: getSchemaAtOwner(latestDoc, owner),
      syncedExample: getExampleAtOwner(latestDoc, owner),
    })
  }

  const applySelectionEdit = (
    edit: { text: string; selectionStart: number; selectionEnd: number },
    discrete = false,
  ) => {
    const textarea = textareaRef.current
    if (edit.text !== displayText) {
      if (discrete) {
        flushTypingBatch()
      }
      flushSync(() => {
        handleYamlChange(edit.text)
      })
      if (discrete) {
        flushTypingBatch()
      }
    }
    if (textarea) {
      textarea.focus()
      textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd)
      syncBackdropScroll()
    }
  }

  const handleToggleOptional = (discrete = false) => {
    const textarea = textareaRef.current
    const start = textarea ? textarea.selectionStart : 0
    const end = textarea ? textarea.selectionEnd : 0
    const next = toggleYamlOptionalLines(displayText, start, end)
    applySelectionEdit(next, discrete)
  }

  const jumpToParseError = () => {
    const loc = parseError?.location
    const textarea = textareaRef.current
    if (!loc || !textarea) return
    textarea.focus()
    const start = Math.max(0, Math.min(loc.pos, displayText.length))
    const end = Math.max(start, Math.min(loc.endPos, displayText.length))
    textarea.setSelectionRange(start, end)
    textarea.scrollTop = Math.max(0, (loc.line - 2) * EDITOR_LINE_HEIGHT_PX)
    syncBackdropScroll()
  }

  const handleYamlKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return

    if (e.key === 'Escape') {
      e.currentTarget.blur()
      return
    }

    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'o') {
      e.preventDefault()
      handleToggleOptional(false)
      return
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      const textarea = e.currentTarget
      const next = applyYamlEnterIndent(
        displayText,
        textarea.selectionStart,
        textarea.selectionEnd,
      )
      applySelectionEdit(next)
      return
    }

    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      const textarea = e.currentTarget
      const next = applyYamlTabIndent(
        displayText,
        textarea.selectionStart,
        textarea.selectionEnd,
        e.shiftKey,
      )
      applySelectionEdit(next)
    }
  }

  const openCustomEditor = () => {
    flushSync(() => {
      setPickerOpen(false)
      setCustomOpenOwnerId(ownerId)
    })
    textareaRef.current?.focus()
  }

  if (allowRootRef && schema?.$ref) {
    return (
      <div
        ref={bodyDropRef}
        aria-label={dropZoneLabel}
        className={cn(
          'm3-morph-card rounded-[22px] border p-3.5',
          isBodyDropTarget
            ? 'rounded-[28px] border-primary bg-primary-container/65 ring-2 ring-primary/35'
            : dangling
              ? 'border-sleeve/60 bg-sleeve-container/45'
              : 'border-tertiary/35 bg-tertiary-container/30',
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <ShapeBadge
              shape={isBodyDropTarget ? 'softBurst' : dangling ? 'softBurst' : 'clover8'}
              tone={isBodyDropTarget ? 'primary' : dangling ? 'sleeve' : 'tertiary'}
              size="sm"
              interactive
            >
              {dangling ? (
                <AlertTriangle className="size-3" />
              ) : (
                <Link2 className="size-3" />
              )}
            </ShapeBadge>
            <div className="min-w-0">
              <p className="truncate font-mono text-xs font-bold text-foreground">
                {dangling
                  ? `Missing template: ${linkedRefName ?? schema.$ref}`
                  : (linkedRefName ?? schema.$ref)}
              </p>
              <p className="mt-0.5 font-mono text-[11px] break-all text-muted-foreground">
                $ref: {schema.$ref}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {dangling && linkedRefName ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => recreateMissingTemplate(linkedRefName)}
              >
                <RotateCcw className="size-3" />
                Recreate
              </Button>
            ) : (
              linkedRefName && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => selectTemplate(linkedRefName)}
                  >
                    <Pencil className="size-3" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => detachSchemaRef(owner)}
                  >
                    Detach copy
                  </Button>
                </>
              )
            )}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                setCustomOpenOwnerId(null)
                clearSchemaRef(owner)
              }}
            >
              <Unlink className="size-3" />
              Clear
            </Button>
          </div>
        </div>

        {linkedTemplate && (
          <ExpandableYamlPreview yaml={linkedPreviewYaml} className="mt-2.5" />
        )}

        <p className="mt-2 text-[11px] text-muted-foreground">
          {isBodyDropTarget
            ? 'Release to swap linked template'
            : 'Drop another template here to replace this $ref.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-2.5">
      {allowRootRef && (
        <div ref={pickerContainerRef} className="relative">
          <button
            ref={bodyDropRef}
            type="button"
            aria-label={dropZoneLabel}
            aria-haspopup="menu"
            aria-expanded={isPickerOpen}
            onClick={togglePicker}
            className={cn(
              'm3-morph-card flex w-full items-center justify-between gap-2 rounded-[20px] border-2 border-dashed px-3 py-2 text-left text-xs outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/35',
              isBodyDropTarget
                ? 'rounded-[26px] border-primary bg-primary-container/70 text-on-primary-container ring-2 ring-primary/35'
                : isDraggingTemplate
                  ? 'border-sleeve bg-sleeve-container/50 text-on-sleeve-container'
                  : isPickerOpen
                    ? 'border-primary/60 bg-primary-container/35 text-foreground'
                    : 'border-border bg-surface-lowest/85 text-muted-foreground hover:border-primary/45 hover:bg-primary-container/25 hover:text-foreground',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <ShapeBadge
                shape={isBodyDropTarget ? 'softBurst' : isDraggingTemplate ? 'sunny' : 'flower'}
                tone={isBodyDropTarget ? 'primary' : isDraggingTemplate ? 'sleeve' : 'tertiary'}
                size="xs"
                shapeClassName={isBodyDropTarget ? 'rotate-18' : undefined}
              >
                <Link2 className="size-2.5" aria-hidden="true" />
              </ShapeBadge>
              <span className="truncate font-medium">
                {isBodyDropTarget
                  ? 'Release to link template ($ref)'
                  : isDraggingTemplate
                    ? 'Drop here to link entire body ($ref)'
                    : isCustomEditorExpanded
                      ? 'Drop or click to link a template ($ref)'
                      : 'Drop a template or click to add a body'}
              </span>
            </span>
            {!isDraggingTemplate && (
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'size-3.5 shrink-0 text-muted-foreground transition-transform duration-200',
                  isPickerOpen && 'rotate-180 text-foreground',
                )}
              />
            )}
          </button>

          {isPickerOpen &&
            pickerPosition &&
            createPortal(
              <div
                ref={pickerMenuRef}
                role="menu"
                aria-label={`Templates for ${dropZoneLabel}`}
                style={{
                  position: 'fixed',
                  left: pickerPosition.left,
                  width: pickerPosition.width,
                  top: pickerPosition.top,
                  bottom: pickerPosition.bottom,
                  maxHeight: pickerPosition.maxHeight,
                }}
                className="z-50 overflow-y-auto rounded-[20px] border border-border bg-surface-lowest p-1.5 shadow-xl"
              >
                <div className="flex flex-col gap-0.5">
                  {!isCustomEditorExpanded && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={openCustomEditor}
                      className="flex w-full items-center gap-2 rounded-[14px] px-2.5 py-2 text-left text-xs font-semibold text-foreground transition-colors hover:bg-primary-container/60 hover:text-on-primary-container focus-visible:bg-primary-container/60 focus-visible:outline-none"
                    >
                      <FileCode2 className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span>Custom YAML / JSON body</span>
                    </button>
                  )}

                  {templateEntries.length > 0 && (
                    <>
                      {!isCustomEditorExpanded && (
                        <div className="mt-1 border-t border-border/60 px-2.5 pt-1.5 pb-0.5">
                          <span className="font-expressive text-[10px] font-bold tracking-wide text-muted-foreground uppercase">
                            Link template ($ref)
                          </span>
                        </div>
                      )}
                      {templateEntries.map(([name, tplSchema]) => (
                        <button
                          key={name}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setCustomOpenOwnerId(null)
                            linkSchemaRef(owner, name)
                            setPickerOpen(false)
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-[14px] px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-tertiary-container/55 hover:text-on-tertiary-container focus-visible:bg-tertiary-container/55 focus-visible:outline-none"
                        >
                          <span className="truncate font-mono font-semibold text-foreground">
                            {name}
                          </span>
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            {describeSchemaBrief(tplSchema)}
                          </span>
                        </button>
                      ))}
                    </>
                  )}

                  <div
                    className={cn(
                      (templateEntries.length > 0 || !isCustomEditorExpanded) &&
                        'mt-1 border-t border-border/60 pt-1',
                    )}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPickerOpen(false)
                        addTemplate()
                      }}
                      className="flex w-full items-center gap-1.5 rounded-[14px] px-2.5 py-1.5 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-low hover:text-foreground focus-visible:bg-surface-low focus-visible:outline-none"
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      New template
                    </button>
                  </div>
                </div>
              </div>,
              document.body,
            )}
        </div>
      )}

      {isCustomEditorExpanded && (
        <div
          ref={yamlDropRef}
          aria-label={yamlDropLabel(owner)}
          className={cn(
            'm3-morph-card rounded-[22px] border p-2.5',
            isYamlDropTarget
              ? 'rounded-[26px] border-primary bg-primary-container/55 ring-2 ring-primary/35'
              : isDraggingTemplate
                ? 'border-dashed border-sleeve bg-sleeve-container/35'
                : parseError
                  ? 'border-sleeve bg-sleeve-container/35'
                  : 'border-border/80 bg-surface-lowest',
          )}
        >
          <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[11px] font-medium text-muted-foreground">
                {isYamlDropTarget ? 'Release to insert $ref field' : 'YAML / JSON'}
              </span>
              {!isYamlDropTarget && fieldCounts && (
                <span
                  aria-label="Schema field summary"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-high/80 px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                >
                  {fieldCounts.required > 0 && <span>{fieldCounts.required} req</span>}
                  {fieldCounts.required > 0 && fieldCounts.optional > 0 && (
                    <span aria-hidden="true">·</span>
                  )}
                  {fieldCounts.optional > 0 && (
                    <span className="text-on-sleeve-container">{fieldCounts.optional} opt</span>
                  )}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-label="Toggle optional on current line"
                title="Toggle !opt on current line (Alt+O)"
                disabled={displayText.length === 0}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleToggleOptional(true)}
                className="m3-morph-button inline-flex h-5 items-center justify-center rounded-full border border-sleeve/45 bg-sleeve-container/65 px-2 font-mono text-[10px] font-semibold text-on-sleeve-container outline-none hover:border-sleeve hover:bg-sleeve-container focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45"
              >
                !opt
              </button>
              {schema && (
                <button
                  type="button"
                  aria-label="Preview OpenAPI schema"
                  aria-pressed={showSchemaPreview}
                  title="Preview OpenAPI schema"
                  onClick={() => setShowSchemaPreview((prev) => !prev)}
                  className={cn(
                    'm3-morph-button inline-flex size-5 items-center justify-center rounded-full border outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/40',
                    showSchemaPreview
                      ? 'border-primary/50 bg-primary-container text-on-primary-container'
                      : 'border-border/80 bg-surface-low text-muted-foreground hover:border-primary/40 hover:bg-primary-container/60 hover:text-on-primary-container',
                  )}
                >
                  <Braces className="size-3" aria-hidden="true" />
                </button>
              )}
              <HelpTooltip label="YAML editor shortcuts" align="right">
                <ul className="space-y-1.5">
                  <li>
                    Fields are <strong>required</strong> by default; add{' '}
                    <code className="rounded bg-sleeve-container/80 px-1 py-0.5 font-mono text-[10px] text-on-sleeve-container">
                      !opt
                    </code>{' '}
                    (or{' '}
                    <code className="rounded bg-sleeve-container/80 px-1 py-0.5 font-mono text-[10px] text-on-sleeve-container">
                      !optional
                    </code>
                    ) for optional fields
                  </li>
                  <li>
                    <code className="rounded bg-surface-high px-1 py-0.5 font-mono text-[10px]">
                      Alt+O
                    </code>{' '}
                    toggles{' '}
                    <code className="rounded bg-sleeve-container/80 px-1 py-0.5 font-mono text-[10px] text-on-sleeve-container">
                      !opt
                    </code>{' '}
                    on the active line(s)
                  </li>
                  <li>
                    <code className="rounded bg-surface-high px-1 py-0.5 font-mono text-[10px]">
                      Enter
                    </code>{' '}
                    auto-indents;{' '}
                    <code className="rounded bg-surface-high px-1 py-0.5 font-mono text-[10px]">
                      Tab
                    </code>{' '}
                    /{' '}
                    <code className="rounded bg-surface-high px-1 py-0.5 font-mono text-[10px]">
                      Shift+Tab
                    </code>{' '}
                    indents or outdents
                  </li>
                  <li>
                    <code className="rounded bg-surface-high px-1 py-0.5 font-mono text-[10px]">
                      Esc
                    </code>{' '}
                    exits the editor
                  </li>
                  <li>
                    Use{' '}
                    <code className="rounded bg-tertiary-container/65 px-1 py-0.5 font-mono text-[10px] text-on-tertiary-container">
                      $ref: TemplateName
                    </code>{' '}
                    or drag a template here
                  </li>
                </ul>
              </HelpTooltip>
              {allowRootRef && !hasStoredBody && !hasLiveLocalEdit && (
                <button
                  type="button"
                  aria-label="Hide empty body editor"
                  title="Hide empty body editor"
                  onClick={() => setCustomOpenOwnerId(null)}
                  className="m3-morph-button inline-flex size-5 items-center justify-center rounded-full border border-border/80 bg-surface-low text-muted-foreground outline-none hover:border-destructive/40 hover:bg-destructive-container hover:text-on-destructive-container focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Clean unclipped reading-glasses editor surface with zero-dep syntax backdrop */}
          <div
            style={{ height: `${editorHeightPx}px` }}
            className={cn(
              'relative min-h-[122px] w-full resize-y overflow-hidden rounded-[16px] border bg-code-surface focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/35',
              parseError ? 'border-sleeve/80' : 'border-code-border',
            )}
          >
            <pre
              ref={backdropRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 m-0 overflow-hidden font-mono text-xs leading-5 whitespace-pre select-none [tab-size:2]"
            >
              <code className="block w-max min-w-full px-3 py-2.5 font-mono text-xs leading-5">
                {displayText.length > 0 &&
                  highlightedLines.map((tokens, lineIdx) => {
                    const lineNumber = lineIdx + 1
                    const isErrorLine = errorLineNumber === lineNumber
                    return (
                      <span
                        key={lineIdx}
                        className={cn(
                          'block h-5 min-w-full',
                          isErrorLine && 'rounded-[4px] bg-destructive-container/45',
                        )}
                      >
                        {tokens.length === 0
                          ? ' '
                          : tokens.map((token, tokenIdx) => (
                              <span
                                key={tokenIdx}
                                className={HIGHLIGHT_TOKEN_CLASSES[token.kind]}
                              >
                                {token.text}
                              </span>
                            ))}
                      </span>
                    )
                  })}
              </code>
            </pre>

            <textarea
              ref={textareaRef}
              aria-label={yamlInputLabel(owner)}
              aria-invalid={parseError ? true : undefined}
              value={displayText}
              placeholder={YAML_PLACEHOLDER}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              onChange={(e) => handleYamlChange(e.target.value)}
              onKeyDown={handleYamlKeyDown}
              onScroll={syncBackdropScroll}
              onBlur={flushTypingBatch}
              className="absolute inset-0 size-full resize-none overflow-auto bg-transparent px-3 py-2.5 font-mono text-xs leading-5 whitespace-pre text-transparent caret-foreground outline-none selection:bg-primary/25 selection:text-transparent placeholder:text-muted-foreground/60 [tab-size:2]"
            />
          </div>

          {parseError && (
            <div
              role="status"
              className="mt-2 flex flex-wrap items-start justify-between gap-2 rounded-2xl border border-sleeve/50 bg-sleeve-container/75 px-2.5 py-2 text-[11px] text-on-sleeve-container"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <ShapeBadge shape="softBurst" tone="destructive" size="xs">
                  <AlertTriangle className="size-2.5" />
                </ShapeBadge>
                <span className="leading-snug">
                  YAML parse error (last valid schema kept): {parseError.message}
                </span>
              </div>
              {parseError.location && (
                <button
                  type="button"
                  aria-label={`Jump to YAML error at line ${parseError.location.line}, column ${parseError.location.col}`}
                  onClick={jumpToParseError}
                  className="m3-morph-button shrink-0 rounded-full border border-destructive/35 bg-surface-lowest/85 px-2 py-0.5 font-mono text-[10px] font-semibold text-on-destructive-container hover:bg-destructive-container focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                >
                  Line {parseError.location.line}, Col {parseError.location.col}
                </button>
              )}
            </div>
          )}

          {showSchemaPreview && schemaJsonPreview && (
            <div className="mt-2 space-y-1">
              <p className="font-expressive px-0.5 text-[10px] font-bold tracking-wide text-muted-foreground uppercase">
                Inferred OpenAPI schema
              </p>
              <pre className="max-h-56 overflow-auto rounded-2xl border border-code-border bg-code-surface p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
                {schemaJsonPreview}
              </pre>
            </div>
          )}
        </div>
      )}

      {referencedTemplates.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {referencedTemplates.map((refInfo) =>
            refInfo.dangling ? (
              <div
                key={refInfo.name}
                className="flex items-center gap-1.5 rounded-full border border-sleeve/55 bg-sleeve-container px-2.5 py-1 text-[11px] text-on-sleeve-container"
              >
                <AlertTriangle className="size-3 shrink-0" />
                <span className="font-mono font-semibold">Missing template: {refInfo.name}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => recreateMissingTemplate(refInfo.name)}
                >
                  <RotateCcw className="size-3" />
                  Recreate
                </Button>
              </div>
            ) : (
              <Badge
                key={refInfo.name}
                variant="tertiary"
                className="gap-1 py-0.5 pr-1 pl-2.5 font-mono text-[11px]"
              >
                <Link2 className="size-3" />
                <span>{refInfo.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Open template ${refInfo.name}`}
                  className="size-5 text-on-tertiary-container/80 hover:bg-surface-lowest/70 hover:text-on-tertiary-container"
                  onClick={() => selectTemplate(refInfo.name)}
                >
                  <Pencil className="size-2.5" />
                </Button>
              </Badge>
            ),
          )}
        </div>
      )}
    </div>
  )
}
