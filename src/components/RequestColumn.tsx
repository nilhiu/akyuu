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
  resolvePathParameters,
  type FieldType,
  type HttpMethod,
  type ParameterLocation,
  type ParameterObject,
} from '@/lib/openapi'
import { useDraftStore } from '@/lib/store'

const PRIMITIVE_PARAM_TYPES = FIELD_TYPES.filter((t) => t !== 'object' && t !== 'array')

function PathParametersList({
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
    <div className="space-y-1.5" aria-label="Path parameters">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-[11px] font-medium text-muted-foreground">Path parameters</span>
        <span className="text-[11px] text-muted-foreground">
          From path · shared across all methods
        </span>
      </div>
      {parameters.map((param) => (
        <div key={param.name} className="rounded-md border border-border bg-card p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <code className="inline-flex h-7 min-w-24 flex-1 items-center rounded-md border border-border/80 bg-muted/40 px-2 font-mono text-xs font-medium text-foreground">
              {`{${param.name}}`}
            </code>
            <Badge variant="secondary" className="h-7 px-2 font-mono text-[11px]">
              path
            </Badge>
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
            value={param.description ?? ''}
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
  const pathItem = useDraftStore((s) => s.doc.paths[path])
  const op = useDraftStore((s) => (method ? s.doc.paths[path]?.[method] : undefined))
  const addParameter = useDraftStore((s) => s.addParameter)
  const updateParameter = useDraftStore((s) => s.updateParameter)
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
        <header className="flex items-center justify-between border-b border-border bg-muted/30 px-3 py-2">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Request
          </h2>
        </header>
        {pathParameters.length > 0 ? (
          <div className="flex-1 space-y-5 overflow-y-auto p-3">
            <PathParametersList path={path} parameters={pathParameters} />
            <p className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              Select or add an HTTP method to define query/header parameters and request body.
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

  const parameters = op.parameters ?? []
  const totalParamCount = pathParameters.length + parameters.length
  const hasBody = Boolean(op.requestBody)
  const mediaType = getPrimaryMediaType(op.requestBody?.content)

  return (
    <section
      aria-label="Request column"
      className="flex min-h-0 flex-col border-b border-border bg-background lg:border-r lg:border-b-0"
    >
      <header className="flex items-center justify-between border-b border-border bg-muted/30 px-3 py-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Request
          </h2>
          <MethodBadge method={method} compact />
        </div>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto p-3">
        {/* Parameters & Request Headers */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-foreground">
              Parameters &amp; Headers ({totalParamCount})
            </h3>
            <div className="flex flex-wrap gap-1">
              {OPERATION_PARAMETER_LOCATIONS.map((loc) => (
                <Button
                  key={loc}
                  type="button"
                  variant="outline"
                  size="xs"
                  aria-label={`Add ${loc} parameter`}
                  onClick={() => addParameter(path, method, loc)}
                >
                  <Plus className="size-3" />
                  {loc}
                </Button>
              ))}
            </div>
          </div>

          {totalParamCount === 0 ? (
            <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
              No parameters yet. Add <code className="font-mono">{'{param}'}</code> to the path or
              add query, header, or cookie parameters.
            </p>
          ) : (
            <div className="space-y-3">
              <PathParametersList path={path} parameters={pathParameters} />
              {parameters.length > 0 && (
                <div className="space-y-1.5" aria-label="Operation parameters">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Operation parameters
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Specific to {method.toUpperCase()}
                    </span>
                  </div>
                  {parameters.map((param, idx) => {
                    const locationOptions = (
                      OPERATION_PARAMETER_LOCATIONS as readonly string[]
                    ).includes(param.in)
                      ? OPERATION_PARAMETER_LOCATIONS
                      : [...OPERATION_PARAMETER_LOCATIONS, param.in]

                    return (
                      <div
                        key={`${param.in}-${idx}`}
                        className="rounded-md border border-border bg-card p-2"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Input
                            aria-label={`Parameter ${idx + 1} name`}
                            value={param.name}
                            placeholder="name"
                            className="h-7 min-w-24 flex-1 font-mono text-xs"
                            onChange={(e) =>
                              updateParameter(path, method, idx, { name: e.target.value })
                            }
                            onBlur={flushTypingBatch}
                          />
                          <select
                            aria-label={`Parameter ${idx + 1} location`}
                            value={param.in}
                            onChange={(e) =>
                              updateParameter(path, method, idx, {
                                in: e.target.value as ParameterLocation,
                              })
                            }
                            className="h-7 rounded-md border border-input bg-background px-1.5 text-xs outline-none focus-visible:border-ring"
                          >
                            {locationOptions.map((loc) => (
                              <option key={loc} value={loc}>
                                {loc}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label={`Parameter ${idx + 1} type`}
                            value={getSchemaPrimaryType(param.schema)}
                            onChange={(e) =>
                              updateParameter(path, method, idx, {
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
                              aria-label={`Parameter ${idx + 1} required`}
                              checked={Boolean(param.required)}
                              onChange={(e) =>
                                updateParameter(path, method, idx, { required: e.target.checked })
                              }
                              className="size-3.5 accent-primary"
                            />
                            Req
                          </label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Remove parameter ${param.name || idx + 1}`}
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => removeParameter(path, method, idx)}
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </div>
                        <Input
                          aria-label={`Parameter ${idx + 1} description`}
                          value={param.description ?? ''}
                          placeholder="Description (optional)"
                          className="mt-1.5 h-7 text-xs"
                          onChange={(e) =>
                            updateParameter(path, method, idx, { description: e.target.value })
                          }
                          onBlur={flushTypingBatch}
                        />
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Request Body */}
        <div className="space-y-2.5 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-foreground">Request Body</h3>
            {hasBody && (
              <div className="flex items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground select-none">
                  <input
                    type="checkbox"
                    aria-label="Request body required"
                    checked={Boolean(op.requestBody?.required)}
                    onChange={(e) =>
                      updateRequestBodyMeta(path, method, { required: e.target.checked })
                    }
                    className="size-3.5 accent-primary"
                  />
                  Required
                </label>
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
                value={op.requestBody?.description ?? ''}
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
        </div>
      </div>
    </section>
  )
}
