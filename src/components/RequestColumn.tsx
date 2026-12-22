import { Plus, Trash2 } from 'lucide-react'
import { CommitInput } from '@/components/CommitInput'
import { MethodBadge } from '@/components/MethodBadge'
import { SchemaEditor } from '@/components/SchemaEditor'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DEFAULT_MEDIA_TYPE,
  FIELD_TYPES,
  PARAMETER_LOCATIONS,
  getPrimaryMediaType,
  getSchemaPrimaryType,
  type FieldType,
  type HttpMethod,
  type ParameterLocation,
} from '@/lib/openapi'
import { useDraftStore } from '@/lib/store'

export function RequestColumn({
  path,
  method,
  isDraggingTemplate,
}: {
  path: string
  method: HttpMethod | null
  isDraggingTemplate: boolean
}) {
  const op = useDraftStore((s) => (method ? s.doc.paths[path]?.[method] : undefined))
  const addParameter = useDraftStore((s) => s.addParameter)
  const updateParameter = useDraftStore((s) => s.updateParameter)
  const removeParameter = useDraftStore((s) => s.removeParameter)
  const updateRequestBodyMeta = useDraftStore((s) => s.updateRequestBodyMeta)
  const renameRequestMediaType = useDraftStore((s) => s.renameRequestMediaType)
  const removeRequestBody = useDraftStore((s) => s.removeRequestBody)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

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
        <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-muted-foreground">
          Select or add an HTTP method to define its request.
        </div>
      </section>
    )
  }

  const parameters = op.parameters ?? []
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
              Parameters &amp; Headers ({parameters.length})
            </h3>
            <div className="flex flex-wrap gap-1">
              {(['query', 'header', 'path', 'cookie'] as const).map((loc) => (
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

          {parameters.length === 0 ? (
            <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
              No query, path, header, or cookie parameters yet.
            </p>
          ) : (
            <div className="space-y-1.5">
              {parameters.map((param, idx) => (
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
                      {PARAMETER_LOCATIONS.map((loc) => (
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
                      {FIELD_TYPES.filter((t) => t !== 'object' && t !== 'array').map((t) => (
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
              ))}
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
