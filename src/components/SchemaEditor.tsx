import { useMemo, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { useDroppable } from '@dnd-kit/react'
import { cn } from 'cn'
import {
  AlertTriangle,
  Link2,
  Pencil,
  RotateCcw,
  Unlink,
} from 'lucide-react'
import { ShapeBadge } from '@/components/ExpressiveShape'
import {
  TEMPLATE_DRAG_TYPE,
  ownerKey,
  type CanvasDropData,
} from '@/components/dnd'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  collectReferencedTemplates,
  getExampleAtOwner,
  getSchemaAtOwner,
  getTemplateEntries,
  isDanglingSchemaRef,
  isPlainRecord,
  parseSchemaRef,
  type SchemaObject,
  type SchemaOwner,
} from '@/lib/openapi'
import { applyYamlTabIndent, schemaToExampleYaml } from '@/lib/schemaYaml'
import { draftStore, useDraftStore } from '@/lib/store'

const YAML_PLACEHOLDER = `id: 1
name: Ada
active: true
tags:
  - admin
meta:
  score: 9.5`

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
  const doc = useDraftStore((s) => s.doc)
  const applySchemaYaml = useDraftStore((s) => s.applySchemaYaml)
  const insertSchemaRefField = useDraftStore((s) => s.insertSchemaRefField)
  const linkSchemaRef = useDraftStore((s) => s.linkSchemaRef)
  const detachSchemaRef = useDraftStore((s) => s.detachSchemaRef)
  const clearSchemaRef = useDraftStore((s) => s.clearSchemaRef)
  const recreateMissingTemplate = useDraftStore((s) => s.recreateMissingTemplate)
  const selectTemplate = useDraftStore((s) => s.selectTemplate)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  const ownerId = ownerKey(owner)
  const schema = getSchemaAtOwner(doc, owner)
  const example = getExampleAtOwner(doc, owner)
  const externalYaml = useMemo(() => schemaToExampleYaml(schema, example), [schema, example])

  const [localEdit, setLocalEdit] = useState<{
    ownerId: string
    text: string
    error: string | null
    syncedSchema: SchemaObject | undefined
    syncedExample: unknown
  } | null>(null)

  const isLocalCurrent =
    localEdit !== null &&
    localEdit.ownerId === ownerId &&
    localEdit.syncedSchema === schema &&
    localEdit.syncedExample === example

  const displayText = isLocalCurrent ? localEdit.text : externalYaml
  const parseError = isLocalCurrent ? localEdit.error : null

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
    disabled: Boolean(allowRootRef && schema?.$ref),
    collisionPriority: 2,
    data: yamlDropData,
  })

  const templateNames = getTemplateEntries(doc).map(([name]) => name)
  const linkedRefName = parseSchemaRef(schema?.$ref)
  const dangling = isDanglingSchemaRef(doc, schema)
  const rawLinkedTemplate = linkedRefName ? doc.components?.schemas?.[linkedRefName] : undefined
  const linkedTemplate = isPlainRecord(rawLinkedTemplate) ? rawLinkedTemplate : undefined
  const linkedPreviewYaml = useMemo(() => {
    if (!linkedTemplate) return ''
    const linkedExample =
      Array.isArray(linkedTemplate.examples) && linkedTemplate.examples.length > 0
        ? linkedTemplate.examples[0]
        : linkedTemplate.example
    return schemaToExampleYaml(linkedTemplate, linkedExample)
  }, [linkedTemplate])
  const referencedTemplates = useMemo(
    () => collectReferencedTemplates(doc, schema),
    [doc, schema],
  )

  const handleYamlChange = (nextText: string) => {
    const result = applySchemaYaml(owner, nextText)
    const latestDoc = draftStore.getState().doc
    setLocalEdit({
      ownerId,
      text: nextText,
      error: result.ok ? null : result.error,
      syncedSchema: getSchemaAtOwner(latestDoc, owner),
      syncedExample: getExampleAtOwner(latestDoc, owner),
    })
  }

  const handleYamlKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.currentTarget.blur()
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
      if (next.text !== displayText) {
        flushSync(() => {
          handleYamlChange(next.text)
        })
      }
      textarea.setSelectionRange(next.selectionStart, next.selectionEnd)
    }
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
              <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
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
              onClick={() => clearSchemaRef(owner)}
            >
              <Unlink className="size-3" />
              Clear
            </Button>
          </div>
        </div>

        {linkedTemplate && (
          <div className="mt-2.5 rounded-2xl border border-code-border bg-code-surface p-2.5">
            {linkedPreviewYaml.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">Template has no schema yet.</p>
            ) : (
              <pre className="max-h-40 overflow-auto font-mono text-[11px] leading-relaxed text-foreground">
                {linkedPreviewYaml}
              </pre>
            )}
          </div>
        )}

        <p className="mt-2 text-[11px] text-muted-foreground">
          {isBodyDropTarget
            ? 'Release to swap linked template'
            : 'Drop another template here to replace this $ref.'}
        </p>
      </div>
    )
  }

  const schemaJsonPreview = schema ? JSON.stringify(schema, null, 2) : null

  return (
    <div className="space-y-2.5">
      {allowRootRef && (
        <div
          ref={bodyDropRef}
          aria-label={dropZoneLabel}
          className={cn(
            'm3-morph-card flex flex-wrap items-center justify-between gap-2 rounded-[20px] border-2 border-dashed px-3 py-2 text-xs',
            isBodyDropTarget
              ? 'rounded-[26px] border-primary bg-primary-container/70 text-on-primary-container ring-2 ring-primary/35'
              : isDraggingTemplate
                ? 'border-sleeve bg-sleeve-container/50 text-on-sleeve-container'
                : 'border-border bg-surface-lowest/85 text-muted-foreground',
          )}
        >
          <div className="flex items-center gap-2">
            <ShapeBadge
              shape={isBodyDropTarget ? 'softBurst' : isDraggingTemplate ? 'sunny' : 'flower'}
              tone={isBodyDropTarget ? 'primary' : isDraggingTemplate ? 'sleeve' : 'tertiary'}
              size="xs"
              shapeClassName={isBodyDropTarget ? 'rotate-18' : undefined}
            >
              <Link2 className="size-2.5" aria-hidden="true" />
            </ShapeBadge>
            <span className="font-medium">
              {isBodyDropTarget
                ? 'Release to link template ($ref)'
                : 'Drop a template here to link entire body ($ref)'}
            </span>
          </div>
          {templateNames.length > 0 && (
            <select
              aria-label={`Pick template for ${dropZoneLabel}`}
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  linkSchemaRef(owner, e.target.value)
                }
              }}
              className="h-7 rounded-full border border-input bg-surface-lowest px-2.5 text-[11px] text-foreground outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/35"
            >
              <option value="">Link template...</option>
              {templateNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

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
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
          <span className="text-[11px] font-medium text-muted-foreground">
            {isYamlDropTarget
              ? 'Release to insert $ref field'
              : 'Write YAML or paste JSON example'}
          </span>
          {templateNames.length > 0 && (
            <select
              aria-label={`Insert template ref for ${dropZoneLabel}`}
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  insertSchemaRefField(owner, e.target.value)
                }
              }}
              className="h-6.5 rounded-full border border-input bg-surface-low px-2.5 text-[11px] text-foreground outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/35"
            >
              <option value="">Insert $ref...</option>
              {templateNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Clean unclipped reading-glasses editor surface */}
        <textarea
          aria-label={yamlInputLabel(owner)}
          aria-invalid={parseError ? true : undefined}
          value={displayText}
          placeholder={YAML_PLACEHOLDER}
          spellCheck={false}
          rows={owner.kind === 'template' ? 12 : 8}
          onChange={(e) => handleYamlChange(e.target.value)}
          onKeyDown={handleYamlKeyDown}
          onBlur={flushTypingBatch}
          className="w-full resize-y rounded-[16px] border border-code-border bg-code-surface px-3 py-2.5 font-mono text-xs leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/35"
        />

        {parseError && (
          <div
            role="status"
            className="mt-2 flex items-start gap-2 rounded-2xl border border-sleeve/50 bg-sleeve-container/75 px-2.5 py-2 text-[11px] text-on-sleeve-container"
          >
            <ShapeBadge shape="softBurst" tone="destructive" size="xs">
              <AlertTriangle className="size-2.5" />
            </ShapeBadge>
            <span className="leading-snug">
              YAML parse error (last valid schema kept): {parseError}
            </span>
          </div>
        )}

        <p className="mt-2 px-0.5 text-[11px] text-muted-foreground">
          <code className="rounded bg-surface-high px-1 py-0.5 font-mono text-[10px]">Tab</code>{' '}
          indents ·{' '}
          <code className="rounded bg-surface-high px-1 py-0.5 font-mono text-[10px]">Esc</code>{' '}
          exits · Use{' '}
          <code className="rounded bg-tertiary-container/60 px-1 py-0.5 font-mono text-[10px] text-on-tertiary-container">
            {'$ref: TemplateName'}
          </code>{' '}
          or drag a template here.
        </p>
      </div>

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

      {schemaJsonPreview && (
        <details className="rounded-[18px] border border-border/75 bg-surface-low/65 px-3 py-2 text-[11px]">
          <summary className="font-expressive cursor-pointer font-semibold text-muted-foreground select-none">
            Preview OpenAPI schema
          </summary>
          <pre className="mt-2 max-h-56 overflow-auto rounded-2xl border border-code-border bg-code-surface p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
            {schemaJsonPreview}
          </pre>
        </details>
      )}
    </div>
  )
}
