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
    collisionPriority: 3,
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
          'rounded-lg border p-3 transition-colors',
          isBodyDropTarget
            ? 'border-primary bg-primary/10 ring-2 ring-primary/25'
            : dangling
              ? 'border-amber-300 bg-amber-50/70'
              : 'border-border bg-muted/30',
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {dangling ? (
                <AlertTriangle className="size-3.5 shrink-0 text-amber-700" />
              ) : (
                <Link2 className="size-3.5 shrink-0 text-primary" />
              )}
              <span className="truncate font-mono text-xs font-semibold">
                {dangling
                  ? `Missing template: ${linkedRefName ?? schema.$ref}`
                  : (linkedRefName ?? schema.$ref)}
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
              $ref: {schema.$ref}
            </p>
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
          <div className="mt-2.5 rounded-md border border-border/70 bg-background/80 p-2">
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
    <div className="space-y-2">
      {allowRootRef && (
        <div
          ref={bodyDropRef}
          aria-label={dropZoneLabel}
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2 text-xs transition-colors',
            isBodyDropTarget
              ? 'border-primary bg-primary/10 text-foreground ring-2 ring-primary/25'
              : isDraggingTemplate
                ? 'border-primary/70 bg-primary/5 text-foreground'
                : 'border-border bg-muted/20 text-muted-foreground',
          )}
        >
          <span>
            {isBodyDropTarget
              ? 'Release to link template ($ref)'
              : 'Drop a template here to link entire body ($ref)'}
          </span>
          {templateNames.length > 0 && (
            <select
              aria-label={`Pick template for ${dropZoneLabel}`}
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  linkSchemaRef(owner, e.target.value)
                }
              }}
              className="h-7 rounded-md border border-input bg-background px-1.5 text-[11px] text-foreground outline-none focus-visible:border-ring"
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
          'rounded-lg border p-2 transition-colors',
          isYamlDropTarget
            ? 'border-primary bg-primary/10 ring-2 ring-primary/25'
            : isDraggingTemplate
              ? 'border-dashed border-ring/80 bg-muted/20'
              : parseError
                ? 'border-amber-400 bg-amber-50/40'
                : 'border-border bg-background',
        )}
      >
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">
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
              className="h-6 rounded-md border border-input bg-background px-1.5 text-[11px] text-foreground outline-none focus-visible:border-ring"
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
          className="w-full resize-y rounded-md border border-input bg-card px-2.5 py-2 font-mono text-xs leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        />

        {parseError && (
          <p
            role="status"
            className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-800"
          >
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>
              YAML parse error (last valid schema kept): {parseError}
            </span>
          </p>
        )}

        <p className="mt-1.5 text-[11px] text-muted-foreground">
          <code className="font-mono">Tab</code> indents · <code className="font-mono">Esc</code>{' '}
          exits · Use <code className="font-mono">{'$ref: TemplateName'}</code> or drag a template
          here.
        </p>
      </div>

      {referencedTemplates.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {referencedTemplates.map((refInfo) =>
            refInfo.dangling ? (
              <div
                key={refInfo.name}
                className="flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50/70 px-2 py-0.5 text-[11px] text-amber-900"
              >
                <AlertTriangle className="size-3 shrink-0" />
                <span className="font-mono">Missing template: {refInfo.name}</span>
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
                variant="outline"
                className="gap-1 pr-1 font-mono text-[11px]"
              >
                <Link2 className="size-3" />
                <span>{refInfo.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Open template ${refInfo.name}`}
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => selectTemplate(refInfo.name)}
                >
                  <Pencil className="size-3" />
                </Button>
              </Badge>
            ),
          )}
        </div>
      )}

      {schemaJsonPreview && (
        <details className="rounded-md border border-border/70 bg-muted/20 px-2.5 py-1.5 text-[11px]">
          <summary className="cursor-pointer font-medium text-muted-foreground select-none">
            Preview OpenAPI schema
          </summary>
          <pre className="mt-2 max-h-56 overflow-auto rounded bg-background p-2 font-mono text-[11px] leading-relaxed text-foreground">
            {schemaJsonPreview}
          </pre>
        </details>
      )}
    </div>
  )
}
