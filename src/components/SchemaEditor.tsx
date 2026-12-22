import { useDroppable } from '@dnd-kit/react'
import { cn } from 'cn'
import {
  AlertTriangle,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Unlink,
} from 'lucide-react'
import { CommitInput } from '@/components/CommitInput'
import {
  TEMPLATE_DRAG_TYPE,
  ownerKey,
  type CanvasDropData,
} from '@/components/dnd'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  FIELD_TYPES,
  getSchemaAtOwner,
  getSchemaPrimaryType,
  isDanglingSchemaRef,
  parseSchemaRef,
  type FieldType,
  type SchemaObject,
  type SchemaOwner,
} from '@/lib/openapi'
import { useDraftStore } from '@/lib/store'

function FieldRow({
  owner,
  fieldName,
  propSchema,
  isRequired,
  isDraggingTemplate,
}: {
  owner: SchemaOwner
  fieldName: string
  propSchema: SchemaObject
  isRequired: boolean
  isDraggingTemplate: boolean
}) {
  const doc = useDraftStore((s) => s.doc)
  const renameSchemaProperty = useDraftStore((s) => s.renameSchemaProperty)
  const updateSchemaProperty = useDraftStore((s) => s.updateSchemaProperty)
  const toggleSchemaPropertyRequired = useDraftStore((s) => s.toggleSchemaPropertyRequired)
  const removeSchemaProperty = useDraftStore((s) => s.removeSchemaProperty)
  const selectTemplate = useDraftStore((s) => s.selectTemplate)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  const dropData: CanvasDropData = {
    kind: 'schema-field',
    owner,
    fieldName,
  }
  const { ref, isDropTarget } = useDroppable({
    id: `field:${ownerKey(owner)}:${fieldName}`,
    accept: TEMPLATE_DRAG_TYPE,
    collisionPriority: 3,
    data: dropData,
  })

  const directRefName = parseSchemaRef(propSchema.$ref)
  const directDangling = isDanglingSchemaRef(doc, propSchema)
  const primaryType = getSchemaPrimaryType(propSchema)
  const itemRefName = parseSchemaRef(propSchema.items?.$ref)
  const itemDangling = isDanglingSchemaRef(doc, propSchema.items)
  const itemType = getSchemaPrimaryType(propSchema.items)

  return (
    <div
      ref={ref}
      aria-label={`Field ${fieldName}`}
      className={cn(
        'rounded-md border p-2 transition-colors',
        isDropTarget
          ? 'border-primary bg-primary/10 ring-2 ring-primary/25'
          : isDraggingTemplate
            ? 'border-dashed border-ring/70 bg-muted/20'
            : 'border-border bg-background',
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <CommitInput
          value={fieldName}
          ariaLabel={`Field name ${fieldName}`}
          placeholder="fieldName"
          className="min-w-28 flex-1"
          inputClassName="h-7 font-mono text-xs"
          onCommit={(next) => renameSchemaProperty(owner, fieldName, next)}
        />

        {propSchema.$ref ? (
          <div className="flex items-center gap-1">
            <Badge
              variant={directDangling ? 'warning' : 'outline'}
              className="gap-1 font-mono"
            >
              <Link2 className="size-3" />
              {directRefName ?? propSchema.$ref}
              {directDangling ? ' (missing)' : ''}
            </Badge>
            {directRefName && !directDangling && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Open template ${directRefName}`}
                onClick={() => selectTemplate(directRefName)}
              >
                <Pencil className="size-3" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Unlink ref on ${fieldName}`}
              onClick={() => updateSchemaProperty(owner, fieldName, { clearRef: true })}
            >
              <Unlink className="size-3" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <select
              aria-label={`Field type for ${fieldName}`}
              value={primaryType}
              onChange={(e) =>
                updateSchemaProperty(owner, fieldName, { type: e.target.value as FieldType })
              }
              className="h-7 rounded-md border border-input bg-background px-1.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              {FIELD_TYPES.map((typeOption) => (
                <option key={typeOption} value={typeOption}>
                  {typeOption}
                </option>
              ))}
            </select>

            {primaryType === 'array' && (
              <>
                <span className="text-[11px] text-muted-foreground">of</span>
                {propSchema.items?.$ref ? (
                  <div className="flex items-center gap-1">
                    <Badge
                      variant={itemDangling ? 'warning' : 'outline'}
                      className="gap-1 font-mono"
                    >
                      <Link2 className="size-3" />
                      {itemRefName ?? propSchema.items.$ref}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Clear item ref on ${fieldName}`}
                      onClick={() => updateSchemaProperty(owner, fieldName, { itemType: 'string' })}
                    >
                      <Unlink className="size-3" />
                    </Button>
                  </div>
                ) : (
                  <select
                    aria-label={`Array item type for ${fieldName}`}
                    value={itemType}
                    onChange={(e) =>
                      updateSchemaProperty(owner, fieldName, {
                        itemType: e.target.value as FieldType,
                      })
                    }
                    className="h-7 rounded-md border border-input bg-background px-1.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    {FIELD_TYPES.filter((t) => t !== 'array').map((typeOption) => (
                      <option key={typeOption} value={typeOption}>
                        {typeOption}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}
          </div>
        )}

        <label className="flex cursor-pointer items-center gap-1 px-1 text-[11px] text-muted-foreground select-none">
          <input
            type="checkbox"
            aria-label={`Required ${fieldName}`}
            checked={isRequired}
            onChange={() => toggleSchemaPropertyRequired(owner, fieldName)}
            className="size-3.5 accent-primary"
          />
          Req
        </label>

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Remove field ${fieldName}`}
          className="text-muted-foreground hover:text-destructive"
          onClick={() => removeSchemaProperty(owner, fieldName)}
        >
          <Trash2 className="size-3" />
        </Button>
      </div>

      <Input
        aria-label={`Description for ${fieldName}`}
        value={propSchema.description ?? ''}
        placeholder="Description (optional)"
        className="mt-1.5 h-7 text-xs"
        onChange={(e) => updateSchemaProperty(owner, fieldName, { description: e.target.value })}
        onBlur={flushTypingBatch}
      />
    </div>
  )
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
  const addSchemaProperty = useDraftStore((s) => s.addSchemaProperty)
  const linkSchemaRef = useDraftStore((s) => s.linkSchemaRef)
  const detachSchemaRef = useDraftStore((s) => s.detachSchemaRef)
  const clearSchemaRef = useDraftStore((s) => s.clearSchemaRef)
  const recreateMissingTemplate = useDraftStore((s) => s.recreateMissingTemplate)
  const selectTemplate = useDraftStore((s) => s.selectTemplate)

  const bodyDropData: CanvasDropData = {
    kind: 'schema-body',
    owner,
  }
  const { ref: bodyDropRef, isDropTarget } = useDroppable({
    id: `body:${ownerKey(owner)}`,
    accept: TEMPLATE_DRAG_TYPE,
    disabled: !allowRootRef,
    collisionPriority: 1,
    data: bodyDropData,
  })

  const schema = getSchemaAtOwner(doc, owner)
  const templateNames = Object.keys(doc.components?.schemas ?? {})
  const linkedRefName = parseSchemaRef(schema?.$ref)
  const dangling = isDanglingSchemaRef(doc, schema)
  const linkedTemplate = linkedRefName ? doc.components?.schemas?.[linkedRefName] : undefined
  const properties = Object.entries(schema?.properties ?? {})
  const requiredSet = new Set(schema?.required ?? [])

  if (allowRootRef && schema?.$ref) {
    return (
      <div
        ref={bodyDropRef}
        aria-label={dropZoneLabel}
        className={cn(
          'rounded-lg border p-3 transition-colors',
          isDropTarget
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
            {Object.keys(linkedTemplate.properties ?? {}).length === 0 ? (
              <p className="text-[11px] text-muted-foreground">Template has no fields yet.</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {Object.entries(linkedTemplate.properties ?? {}).map(([key, prop]) => {
                  const subRef = parseSchemaRef(prop.$ref)
                  const typeLabel = subRef
                    ? `$ref ${subRef}`
                    : prop.type === 'array'
                      ? `${parseSchemaRef(prop.items?.$ref) ?? getSchemaPrimaryType(prop.items)}[]`
                      : getSchemaPrimaryType(prop)
                  const isReq = linkedTemplate.required?.includes(key)
                  return (
                    <li key={key} className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="truncate">
                        {key}
                        {isReq ? <span className="text-destructive">*</span> : null}
                      </span>
                      <span className="text-muted-foreground">{typeLabel}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}

        <p className="mt-2 text-[11px] text-muted-foreground">
          {isDropTarget
            ? 'Release to swap linked template'
            : 'Drop another template here to replace this $ref.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {allowRootRef && (
        <div
          ref={bodyDropRef}
          aria-label={dropZoneLabel}
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2.5 text-xs transition-colors',
            isDropTarget
              ? 'border-primary bg-primary/10 text-foreground ring-2 ring-primary/25'
              : isDraggingTemplate
                ? 'border-primary/70 bg-primary/5 text-foreground'
                : 'border-border bg-muted/20 text-muted-foreground',
          )}
        >
          <span>
            {isDropTarget
              ? 'Release to link template ($ref)'
              : 'Drop a template here to link $ref'}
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

      {properties.length > 0 && (
        <div className="space-y-1.5">
          {properties.map(([fieldName, propSchema]) => (
            <FieldRow
              key={fieldName}
              owner={owner}
              fieldName={fieldName}
              propSchema={propSchema}
              isRequired={requiredSet.has(fieldName)}
              isDraggingTemplate={isDraggingTemplate}
            />
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => addSchemaProperty(owner)}
        >
          <Plus className="size-3" />
          Add field
        </Button>
        {!allowRootRef && (
          <span className="text-[11px] text-muted-foreground">
            Drop a sidebar template onto any field to nest a <code className="font-mono">$ref</code>
          </span>
        )}
      </div>
    </div>
  )
}
