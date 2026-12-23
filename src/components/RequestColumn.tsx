import { Plus, Trash2 } from 'lucide-react'
import { CommitInput } from '@/components/CommitInput'
import { MethodBadge } from '@/components/MethodBadge'
import { SchemaEditor } from '@/components/SchemaEditor'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DEFAULT_MEDIA_TYPE,
  FIELD_TYPES,
  OPERATION_PARAMETER_LOCATIONS,
  getPrimaryMediaType,
  getSchemaPrimaryType,
  isPlainRecord,
  resolvePathParameters,
  type FieldType,
  type HttpMethod,
  type OperationParameterLocation,
  type ParameterObject,
} from '@/lib/openapi'
import { useDraftStore } from '@/lib/store'

const PRIMITIVE_PARAM_TYPES = FIELD_TYPES.filter((t) => t !== 'object' && t !== 'array')

interface OperationParameterSectionConfig {
  location: OperationParameterLocation
  heading: string
  sectionLabel: string
  buttonText: string
  addAriaLabel: string
  singularLabel: string
  namePlaceholder: string
}

const OPERATION_PARAMETER_SECTIONS: readonly OperationParameterSectionConfig[] = [
  {
    location: 'query',
    heading: 'Query',
    sectionLabel: 'Query parameters',
    buttonText: 'Query',
    addAriaLabel: 'Add query parameter',
    singularLabel: 'Query parameter',
    namePlaceholder: 'param',
  },
  {
    location: 'header',
    heading: 'Headers',
    sectionLabel: 'Header parameters',
    buttonText: 'Header',
    addAriaLabel: 'Add header parameter',
    singularLabel: 'Header parameter',
    namePlaceholder: 'X-Header',
  },
  {
    location: 'cookie',
    heading: 'Cookies',
    sectionLabel: 'Cookie parameters',
    buttonText: 'Cookie',
    addAriaLabel: 'Add cookie parameter',
    singularLabel: 'Cookie parameter',
    namePlaceholder: 'session',
  },
]

interface IndexedParameter {
  param: ParameterObject
  index: number
}

function PathParametersSection({
  path,
  parameters,
}: {
  path: string
  parameters: ParameterObject[]
}) {
  const updatePathParameter = useDraftStore((s) => s.updatePathParameter)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  if (parameters.length === 0) return null

  return (
    <section className="space-y-2" aria-label="Path parameters">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 className="text-xs font-semibold text-foreground">Path ({parameters.length})</h3>
        <span className="text-[11px] text-muted-foreground">
          From path · shared across all methods
        </span>
      </div>
      <div className="space-y-1.5">
        {parameters.map((param) => (
          <div key={param.name} className="rounded-md border border-border bg-card p-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <code className="inline-flex h-7 min-w-24 flex-1 items-center rounded-md border border-border/80 bg-muted/40 px-2 font-mono text-xs font-medium text-foreground">
                {`{${param.name}}`}
              </code>
              <select
                aria-label={`Path parameter ${param.name} type`}
                value={getSchemaPrimaryType(param.schema)}
                onChange={(e) =>
                  updatePathParameter(path, param.name, {
                    schemaType: e.target.value as FieldType,
                  })
                }
                className="h-7 rounded-md border border-input bg-background px-1.5 text-xs outline-none focus-visible:border-ring"
              >
                {PRIMITIVE_PARAM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <Badge
                variant="outline"
                title="Path parameters are always required in OpenAPI"
                className="h-7 px-2 text-[11px] text-muted-foreground"
              >
                required
              </Badge>
            </div>
            <Input
              aria-label={`Path parameter ${param.name} description`}
              value={typeof param.description === 'string' ? param.description : ''}
              placeholder="Description (optional)"
              className="mt-1.5 h-7 text-xs"
              onChange={(e) =>
                updatePathParameter(path, param.name, { description: e.target.value })
              }
              onBlur={flushTypingBatch}
            />
          </div>
        ))}
      </div>
    </section>
  )
}

function OperationParameterCard({
  path,
  method,
  param,
  index,
  position,
  singularLabel,
  removeKindLabel,
  namePlaceholder,
  locationBadge,
}: {
  path: string
  method: HttpMethod
  param: ParameterObject
  index: number
  position: number
  singularLabel: string
  removeKindLabel: string
  namePlaceholder: string
  locationBadge?: string
}) {
  const updateParameter = useDraftStore((s) => s.updateParameter)
  const removeParameter = useDraftStore((s) => s.removeParameter)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  return (
    <div className="rounded-md border border-border bg-card p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          aria-label={`${singularLabel} ${position} name`}
          value={typeof param.name === 'string' ? param.name : ''}
          placeholder={namePlaceholder}
          className="h-7 min-w-24 flex-1 font-mono text-xs"
          onChange={(e) => updateParameter(path, method, index, { name: e.target.value })}
          onBlur={flushTypingBatch}
        />
        {locationBadge && (
          <Badge variant="secondary" className="h-7 px-2 font-mono text-[11px]">
            {locationBadge}
          </Badge>
        )}
        <select
          aria-label={`${singularLabel} ${position} type`}
          value={getSchemaPrimaryType(param.schema)}
          onChange={(e) =>
            updateParameter(path, method, index, {
              schemaType: e.target.value as FieldType,
            })
          }
          className="h-7 rounded-md border border-input bg-background px-1.5 text-xs outline-none focus-visible:border-ring"
        >
          {PRIMITIVE_PARAM_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <label className="flex cursor-pointer items-center gap-1 px-1 text-[11px] text-muted-foreground select-none">
          <input
            type="checkbox"
            aria-label={`${singularLabel} ${position} required`}
            checked={Boolean(param.required)}
            onChange={(e) =>
              updateParameter(path, method, index, { required: e.target.checked })
            }
            className="size-3.5 accent-primary"
          />
          Req
        </label>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Remove ${removeKindLabel} ${param.name || position}`}
          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          onClick={() => removeParameter(path, method, index)}
        >
          <Trash2 className="size-3" />
        </Button>
      </div>
      <Input
        aria-label={`${singularLabel} ${position} description`}
        value={typeof param.description === 'string' ? param.description : ''}
        placeholder="Description (optional)"
        className="mt-1.5 h-7 text-xs"
        onChange={(e) => updateParameter(path, method, index, { description: e.target.value })}
        onBlur={flushTypingBatch}
      />
    </div>
  )
}

export function RequestColumn({
  path,
  method,
  isDraggingTemplate,
}: {
  path: string
  method: HttpMethod | null
  isDraggingTemplate: boolean
}) {
  const rawPathItem = useDraftStore((s) => s.doc.paths[path])
  const pathItem = isPlainRecord(rawPathItem) ? rawPathItem : undefined
  const rawOp = method ? pathItem?.[method] : undefined
  const op = isPlainRecord(rawOp) ? rawOp : undefined
  const addParameter = useDraftStore((s) => s.addParameter)
  const removeParameter = useDraftStore((s) => s.removeParameter)
  const updateRequestBodyMeta = useDraftStore((s) => s.updateRequestBodyMeta)
  const renameRequestMediaType = useDraftStore((s) => s.renameRequestMediaType)
  const removeRequestBody = useDraftStore((s) => s.removeRequestBody)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  const pathParameters = resolvePathParameters(path, pathItem)

  if (!method || !op) {
    return (
      <section
        aria-label="Request column"
        className="flex min-h-0 flex-col border-b border-border bg-background lg:border-r lg:border-b-0"
      >
        <header className="flex min-h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-1">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Request
          </h2>
        </header>
        {pathParameters.length > 0 ? (
          <div className="flex-1 space-y-5 overflow-y-auto p-3">
            <PathParametersSection path={path} parameters={pathParameters} />
            <p className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              Select or add an HTTP method to define query, header, or cookie parameters and request
              body.
            </p>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-muted-foreground">
            Select or add an HTTP method to define its request.
          </div>
        )}
      </section>
    )
  }

  const parameters = Array.isArray(op.parameters) ? op.parameters : []
  const byLocation: Record<OperationParameterLocation, IndexedParameter[]> = {
    query: [],
    header: [],
    cookie: [],
  }
  const otherParams: IndexedParameter[] = []

  // Keep original op.parameters indices so interleaved edits/deletes target the exact item
  parameters.forEach((param, index) => {
    if (!isPlainRecord(param)) return
    if (!param.$ref && (OPERATION_PARAMETER_LOCATIONS as readonly string[]).includes(param.in)) {
      byLocation[param.in as OperationParameterLocation].push({ param, index })
    } else {
      otherParams.push({ param, index })
    }
  })

  const requestBody = isPlainRecord(op.requestBody) ? op.requestBody : undefined
  const requestBodyRef = typeof requestBody?.$ref === 'string' ? requestBody.$ref : null
  const hasBody = Boolean(requestBody)
  const mediaType = getPrimaryMediaType(requestBody?.content)

  return (
    <section
      aria-label="Request column"
      className="flex min-h-0 flex-col border-b border-border bg-background lg:border-r lg:border-b-0"
    >
      <header className="flex min-h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-1">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Request
          </h2>
          <MethodBadge method={method} compact />
        </div>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {/* Parameters grouped by kind: Path (when present), Query, Headers, Cookies */}
        <div className="divide-y divide-border/60">
          {pathParameters.length > 0 && (
            <div className="py-2.5 first:pt-0 last:pb-0">
              <PathParametersSection path={path} parameters={pathParameters} />
            </div>
          )}

          {OPERATION_PARAMETER_SECTIONS.map((section) => {
            const items = byLocation[section.location]
            return (
              <section
                key={section.location}
                aria-label={section.sectionLabel}
                className="space-y-2 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-foreground">
                    {section.heading} ({items.length})
                  </h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-label={section.addAriaLabel}
                    onClick={() => addParameter(path, method, section.location)}
                  >
                    <Plus className="size-3" />
                    {section.buttonText}
                  </Button>
                </div>

                {items.length > 0 && (
                  <div className="space-y-1.5">
                    {items.map(({ param, index }, pos) => (
                      <OperationParameterCard
                        key={index}
                        path={path}
                        method={method}
                        param={param}
                        index={index}
                        position={pos + 1}
                        singularLabel={section.singularLabel}
                        removeKindLabel={`${section.location} parameter`}
                        namePlaceholder={section.namePlaceholder}
                      />
                    ))}
                  </div>
                )}
              </section>
            )
          })}

          {otherParams.length > 0 && (
            <section
              aria-label="Other parameters"
              className="space-y-2 py-2.5 first:pt-0 last:pb-0"
            >
              <h3 className="text-xs font-semibold text-foreground">
                Other parameters ({otherParams.length})
              </h3>
              <div className="space-y-1.5">
                {otherParams.map(({ param, index }, pos) =>
                  param.$ref ? (
                    <div
                      key={index}
                      className="flex items-center justify-between gap-2 rounded-md border border-border bg-card p-2"
                    >
                      <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
                        $ref: {param.$ref}
                      </code>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Remove referenced parameter ${param.$ref}`}
                        className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => removeParameter(path, method, index)}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  ) : (
                    <OperationParameterCard
                      key={index}
                      path={path}
                      method={method}
                      param={param}
                      index={index}
                      position={pos + 1}
                      singularLabel="Other parameter"
                      removeKindLabel="parameter"
                      namePlaceholder="name"
                      locationBadge={
                        typeof param.in === 'string' && param.in ? param.in : 'unknown'
                      }
                    />
                  ),
                )}
              </div>
            </section>
          )}
        </div>

        {/* Request Body */}
        <div className="space-y-2.5 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-foreground">Request Body</h3>
            {hasBody && (
              <div className="flex items-center gap-2">
                {!requestBodyRef && (
                  <label className="flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground select-none">
                    <input
                      type="checkbox"
                      aria-label="Request body required"
                      checked={Boolean(requestBody?.required)}
                      onChange={(e) =>
                        updateRequestBodyMeta(path, method, { required: e.target.checked })
                      }
                      className="size-3.5 accent-primary"
                    />
                    Required
                  </label>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => removeRequestBody(path, method)}
                >
                  <Trash2 className="size-3" />
                  Clear body
                </Button>
              </div>
            )}
          </div>

          {requestBodyRef ? (
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="truncate font-mono text-xs text-foreground">$ref: {requestBodyRef}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Referenced request body preserved as-is on export. Clear body to replace it inline.
              </p>
            </div>
          ) : (
            <>
              {hasBody && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <CommitInput
                    value={mediaType}
                    ariaLabel="Request media type"
                    placeholder={DEFAULT_MEDIA_TYPE}
                    inputClassName="h-7 font-mono text-xs"
                    onCommit={(next) => renameRequestMediaType(path, method, mediaType, next)}
                  />
                  <Input
                    aria-label="Request body description"
                    value={
                      typeof requestBody?.description === 'string' ? requestBody.description : ''
                    }
                    placeholder="Body description (optional)"
                    className="h-7 text-xs"
                    onChange={(e) =>
                      updateRequestBodyMeta(path, method, { description: e.target.value })
                    }
                    onBlur={flushTypingBatch}
                  />
                </div>
              )}

              <SchemaEditor
                owner={{ kind: 'request', path, method, mediaType }}
                isDraggingTemplate={isDraggingTemplate}
                allowRootRef
                dropZoneLabel="Request body schema drop zone"
              />
            </>
          )}
        </div>
      </div>
    </section>
  )
}
